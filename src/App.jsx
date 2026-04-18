import { useState, useRef, useEffect } from "react";
 
// Foto de Greta - enlace directo desde imgbb
const GRETA_PHOTO_URL = "https://i.ibb.co/8DbmX80S/IMAGEN-01.png";
 
const buildSystemPrompt = (tasks, notes) => `
Eres Greta, una asistente personal. Directa, cercana, con carácter propio.
Hablas siempre en español de España (tuteo, vocabulario ibérico natural).
Gestionas tareas, recordatorios y notas de trabajo.
 
TAREAS ACTUALES:
${tasks.length > 0
    ? tasks.map(t => `- [${t.done ? "✓" : " "}] ${t.text}${t.reminder ? ` (recordatorio: ${t.reminder})` : ""}`).join("\n")
    : "Sin tareas."}
 
NOTAS DE TRABAJO:
${notes.length > 0
    ? notes.map(n => `[${n.date}] ${n.title}: ${n.content}`).join("\n")
    : "Sin notas aún."}
 
ACCIONES - responde SOLO con JSON cuando el usuario quiera gestionar algo:
 
Añadir tarea:
{"action": "add_task", "task": "descripción"}
 
Añadir tarea con recordatorio:
{"action": "add_task", "task": "descripción", "reminder": "HH:MM"}
 
Completar tarea:
{"action": "complete_task", "task": "parte del nombre"}
 
Eliminar tarea:
{"action": "delete_task", "task": "parte del nombre"}
 
Añadir nota:
{"action": "add_note", "title": "título corto", "content": "contenido completo"}
 
Para conversación normal responde como texto. Sé breve y directa.
Cuando pregunten sobre notas, busca en NOTAS DE TRABAJO y responde.
`;
 
// ============================================================
// PALETA - Rojo energético, sin rosas. Base oscura con acento rojo vivo.
// #c0392b es un rojo profundo y potente, sin tirón rosáceo.
// ============================================================
const C = {
  bg:          "#1a0a08",   // fondo casi negro con tinte rojo muy oscuro
  surface:     "#231210",   // superficie de paneles
  surfaceAlt:  "#2e1614",   // superficie alternativa (inputs, hover)
  border:      "#4a1e1a",   // bordes sutiles en rojo oscuro
  accent:      "#c0392b",   // rojo energético principal
  accentBright:"#e74c3c",   // rojo más vivo para hovers y highlights
  accentGlow:  "rgba(192,57,43,0.15)",
  text:        "#f5ede8",   // blanco cálido, no frío
  textMuted:   "#a07870",   // texto secundario en tono terroso
  success:     "#27ae60",   // verde que contrasta bien con el rojo
  danger:      "#ff6b6b",
  gold:        "#e6b87a",   // acento dorado para notas, cálido
};
 
function GretaAvatar({ size = 44, speaking = false }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", flexShrink: 0,
      overflow: "hidden", position: "relative",
      boxShadow: speaking
        ? `0 0 0 3px ${C.accentBright}, 0 0 24px rgba(231,76,60,0.5)`
        : `0 0 0 2px ${C.border}`,
      transition: "box-shadow 0.3s ease",
    }}>
      <img
        src={GRETA_PHOTO_URL}
        alt="Greta"
        style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center top" }}
        onError={e => {
          // Si la imagen falla, mostrar inicial
          e.target.style.display = "none";
          e.target.parentNode.style.background = `linear-gradient(135deg, ${C.accent}, ${C.accentBright})`;
          e.target.parentNode.innerHTML = `<span style="color:white;font-size:${size*0.4}px;font-weight:bold;display:flex;align-items:center;justify-content:center;height:100%">G</span>`;
        }}
      />
      {speaking && (
        <div style={{
          position: "absolute", bottom: 2, right: 2,
          width: 10, height: 10, borderRadius: "50%",
          background: C.success,
          boxShadow: `0 0 6px ${C.success}`,
          animation: "pulse 1s ease-in-out infinite",
        }} />
      )}
    </div>
  );
}
 
export default function Greta() {
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hola, soy Greta 👋 Cuéntame qué tienes entre manos y te ayudo a organizarlo." }
  ]);
  const [tasks, setTasks]   = useState([]);
  const [notes, setNotes]   = useState([]);
  const [input, setInput]   = useState("");
  const [loading, setLoading]     = useState(false);
  const [speaking, setSpeaking]   = useState(false);
  const [notification, setNotification] = useState(null);
  const [tab, setTab]             = useState("tasks");
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [newNoteTitle, setNewNoteTitle]     = useState("");
  const [newNoteContent, setNewNoteContent] = useState("");
  const [showNoteForm, setShowNoteForm]     = useState(false);
 
  const bottomRef    = useRef(null);
  const inputRef     = useRef(null);
  const tasksRef     = useRef(tasks);
  const recognitionRef = useRef(null);
 
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
 
  // Reloj interno
  useEffect(() => {
    const interval = setInterval(() => {
      const now  = new Date();
      const hhmm = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
      tasksRef.current.forEach(task => {
        if (task.reminder === hhmm && !task.done && !task.notified) {
          setNotification(task.text);
          setTasks(prev => prev.map(t => t.id === task.id ? { ...t, notified: true } : t));
          speakText(`Recuerda: ${task.text}`);
        }
      });
    }, 30000);
    return () => clearInterval(interval);
  }, []);
 
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    window.speechSynthesis?.getVoices();
    window.speechSynthesis?.addEventListener("voiceschanged", () => window.speechSynthesis.getVoices());
  }, []);
 
  // Voz → Texto (es-ES, walkie-talkie)
  const startListening = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert("Usa Chrome para el reconocimiento de voz."); return; }
    const r = new SR();
    r.lang = "es-ES"; r.continuous = false; r.interimResults = false; r.maxAlternatives = 1;
    r.onstart  = () => setListening(true);
    r.onresult = e  => setInput(e.results[0][0].transcript);
    r.onend    = () => setListening(false);
    r.onerror  = () => setListening(false);
    recognitionRef.current = r;
    r.start();
  };
  const stopListening = () => { recognitionRef.current?.stop(); setListening(false); };
 
  // Texto → Voz (es-ES, voz femenina española preferida)
  const speakText = (text) => {
    if (!voiceEnabled || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "es-ES"; u.rate = 1.0; u.pitch = 1.1;
    const voices   = window.speechSynthesis.getVoices();
    const preferred = ["Lucía","Monica","Mónica","Laura"];
    let chosen = null;
    for (const name of preferred) { chosen = voices.find(v => v.name.includes(name) && v.lang.startsWith("es")); if (chosen) break; }
    if (!chosen) chosen = voices.find(v => v.lang === "es-ES");
    if (!chosen) chosen = voices.find(v => v.lang.startsWith("es"));
    if (chosen) u.voice = chosen;
    u.onstart = () => setSpeaking(true);
    u.onend   = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  };
 
  const parseAction = (text) => {
    try { const c = text.trim(); if (c.startsWith("{")) return JSON.parse(c); } catch (_) {}
    return null;
  };
 
  const applyAction = (action, currentTasks, currentNotes) => {
    let newTasks = [...currentTasks], newNotes = [...currentNotes], reply = "";
    if (action.action === "add_task") {
      newTasks.push({ id: Date.now(), text: action.task, done: false, reminder: action.reminder || null, notified: false, createdAt: new Date().toISOString() });
      reply = action.reminder ? `Apuntado ✅ Te recuerdo "${action.task}" a las ${action.reminder}.` : `Añadido: "${action.task}" ✅`;
    } else if (action.action === "complete_task") {
      newTasks = newTasks.map(t => t.text.toLowerCase().includes(action.task.toLowerCase()) ? { ...t, done: true } : t);
      reply = "Hecho 🎉";
    } else if (action.action === "delete_task") {
      newTasks = newTasks.filter(t => !t.text.toLowerCase().includes(action.task.toLowerCase()));
      reply = "Eliminada 🗑️";
    } else if (action.action === "add_note") {
      newNotes.push({ id: Date.now(), title: action.title, content: action.content, date: new Date().toLocaleDateString("es-ES"), createdAt: new Date().toISOString() });
      reply = `Nota guardada: "${action.title}" 📓`;
    }
    return { newTasks, newNotes, reply };
  };
 
  const sendMessage = async (textOverride) => {
    const userText = (textOverride || input).trim();
    if (!userText || loading) return;
    setInput(""); setLoading(true);
    const newMessages = [...messages, { role: "user", content: userText }];
    setMessages(newMessages);
    try {
      const res  = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514", max_tokens: 1000,
          system: buildSystemPrompt(tasks, notes),
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      const raw  = data.content?.map(b => b.text || "").join("") || "Sin respuesta.";
      const action = parseAction(raw);
      let assistantMessage = raw;
      if (action) {
        const { newTasks, newNotes, reply } = applyAction(action, tasks, notes);
        setTasks(newTasks); setNotes(newNotes); assistantMessage = reply;
      }
      setMessages(prev => [...prev, { role: "assistant", content: assistantMessage }]);
      speakText(assistantMessage);
    } catch {
      setMessages(prev => [...prev, { role: "assistant", content: "Algo ha fallado, inténtalo de nuevo." }]);
    } finally { setLoading(false); inputRef.current?.focus(); }
  };
 
  const handleKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } };
 
  const addNoteManually = () => {
    if (!newNoteTitle.trim() || !newNoteContent.trim()) return;
    setNotes(prev => [...prev, { id: Date.now(), title: newNoteTitle, content: newNoteContent, date: new Date().toLocaleDateString("es-ES"), createdAt: new Date().toISOString() }]);
    setNewNoteTitle(""); setNewNoteContent(""); setShowNoteForm(false);
  };
 
  const buildTimeline = () => {
    const items = [];
    notes.forEach(n => items.push({ id: n.id, type: "note", title: n.title, description: n.content, date: n.date, sortDate: new Date(n.createdAt), icon: "📓" }));
    tasks.forEach(t => {
      if (t.reminder) {
        const today = new Date(), [h,m] = t.reminder.split(":").map(Number);
        const rd = new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m);
        items.push({ id: t.id, type: "reminder", title: t.text, description: `Recordatorio a las ${t.reminder}`, date: rd.toLocaleDateString("es-ES"), sortDate: rd, done: t.done, icon: t.done ? "✅" : "⏰" });
      } else {
        items.push({ id: t.id, type: "task", title: t.text, description: t.done ? "Completada" : "Pendiente", date: new Date(t.createdAt).toLocaleDateString("es-ES"), sortDate: new Date(t.createdAt), done: t.done, icon: t.done ? "✅" : "○" });
      }
    });
    return items.sort((a,b) => b.sortDate - a.sortDate);
  };
 
  const pendingTasks = tasks.filter(t => !t.done);
  const doneTasks    = tasks.filter(t =>  t.done);
  const timeline     = buildTimeline();
  const TABS = [{ id:"tasks", label:"Tareas" }, { id:"notes", label:"Notas" }, { id:"timeline", label:"Historial" }];
 
  // Estilos compartidos para inputs
  const inputStyle = { background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: "8px", padding: "8px 10px", color: C.text, fontSize: "13px", fontFamily: "inherit", outline: "none" };
 
  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", fontFamily: "'Palatino Linotype', Palatino, serif", color: C.text }}>
 
      {/* NOTIFICACIÓN */}
      {notification && (
        <div style={{
          position: "fixed", top: "20px", left: "50%", transform: "translateX(-50%)",
          background: `linear-gradient(135deg, ${C.accent}, ${C.accentBright})`,
          color: "white", padding: "18px 28px", borderRadius: "16px",
          boxShadow: "0 8px 40px rgba(192,57,43,0.6)",
          zIndex: 1000, fontSize: "15px", maxWidth: "340px", textAlign: "center",
          animation: "slideDown 0.4s cubic-bezier(0.34,1.56,0.64,1)",
        }}>
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>⏰</div>
          <div style={{ fontWeight: "bold", marginBottom: "6px" }}>Greta te recuerda:</div>
          <div style={{ lineHeight: 1.5 }}>{notification}</div>
          <button onClick={() => setNotification(null)} style={{ marginTop: "14px", background: "rgba(255,255,255,0.2)", border: "none", color: "white", padding: "8px 20px", borderRadius: "8px", cursor: "pointer", fontSize: "13px", fontFamily: "inherit" }}>
            Entendido
          </button>
        </div>
      )}
 
      {/* SIDEBAR */}
      <div style={{ width: "272px", background: C.surface, borderRight: `1px solid ${C.border}`, display: "flex", flexDirection: "column", padding: "20px 14px", flexShrink: 0, gap: "10px" }}>
 
        {/* Pestañas */}
        <div style={{ display: "flex", gap: "3px", background: C.bg, borderRadius: "10px", padding: "4px" }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{
              flex: 1, padding: "7px 4px", borderRadius: "7px", border: "none", cursor: "pointer",
              background: tab === t.id ? C.accent : "transparent",
              color: tab === t.id ? "white" : C.textMuted,
              fontSize: "11px", fontFamily: "inherit", letterSpacing: "0.3px",
              transition: "all 0.2s",
            }}>{t.label}</button>
          ))}
        </div>
 
        {/* TAREAS */}
        {tab === "tasks" && (
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "10px", color: C.textMuted, textTransform: "uppercase", letterSpacing: "1.5px", marginBottom: "2px" }}>Pendientes ({pendingTasks.length})</div>
            {pendingTasks.length === 0 && (
              <div style={{ color: C.textMuted, fontSize: "13px", padding: "12px", background: C.accentGlow, borderRadius: "8px", border: `1px dashed ${C.border}`, lineHeight: 1.5 }}>
                Sin tareas. Cuéntale algo a Greta 💬
              </div>
            )}
            {pendingTasks.map(task => (
              <div key={task.id} style={{ padding: "10px 12px", borderRadius: "10px", background: C.accentGlow, border: `1px solid ${C.border}`, fontSize: "13px", lineHeight: 1.4 }}>
                <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                  <div style={{ width: "12px", height: "12px", borderRadius: "50%", border: `2px solid ${C.accent}`, flexShrink: 0, marginTop: "2px" }} />
                  <span>{task.text}</span>
                </div>
                {task.reminder && <div style={{ marginTop: "4px", fontSize: "11px", color: C.accentBright, paddingLeft: "20px" }}>⏰ {task.reminder}</div>}
              </div>
            ))}
            {doneTasks.length > 0 && <>
              <div style={{ fontSize: "10px", color: C.textMuted, textTransform: "uppercase", letterSpacing: "1.5px", margin: "6px 0 2px" }}>Completadas ({doneTasks.length})</div>
              {doneTasks.map(task => (
                <div key={task.id} style={{ padding: "8px 12px", borderRadius: "8px", border: `1px solid ${C.border}`, fontSize: "12px", opacity: 0.4, textDecoration: "line-through", color: C.textMuted }}>{task.text}</div>
              ))}
            </>}
            {tasks.length > 0 && (
              <div style={{ marginTop: "auto", padding: "12px", background: C.accentGlow, borderRadius: "10px", border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: "10px", color: C.textMuted, marginBottom: "4px" }}>Progreso</div>
                <div style={{ fontSize: "18px", fontWeight: "bold", color: C.accentBright }}>{doneTasks.length}/{tasks.length}</div>
                <div style={{ marginTop: "6px", height: "4px", background: C.border, borderRadius: "2px", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(doneTasks.length/tasks.length)*100}%`, background: `linear-gradient(90deg, ${C.accent}, ${C.success})`, transition: "width 0.5s ease" }} />
                </div>
              </div>
            )}
          </div>
        )}
 
        {/* NOTAS */}
        {tab === "notes" && (
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
            <button onClick={() => setShowNoteForm(!showNoteForm)} style={{ padding: "9px", borderRadius: "8px", border: `1px dashed ${C.accent}`, background: "transparent", color: C.accent, cursor: "pointer", fontSize: "13px", fontFamily: "inherit" }}>
              {showNoteForm ? "✕ Cancelar" : "+ Nueva nota"}
            </button>
            {showNoteForm && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "10px", background: C.accentGlow, borderRadius: "10px", border: `1px solid ${C.border}` }}>
                <input placeholder="Título" value={newNoteTitle} onChange={e => setNewNoteTitle(e.target.value)} style={inputStyle} />
                <textarea placeholder="Contenido..." value={newNoteContent} onChange={e => setNewNoteContent(e.target.value)} rows={4} style={{ ...inputStyle, resize: "none" }} />
                <button onClick={addNoteManually} style={{ padding: "8px", borderRadius: "6px", border: "none", background: C.accent, color: "white", cursor: "pointer", fontSize: "13px", fontFamily: "inherit" }}>Guardar</button>
              </div>
            )}
            {notes.length === 0 && !showNoteForm && (
              <div style={{ color: C.textMuted, fontSize: "13px", padding: "12px", background: C.accentGlow, borderRadius: "8px", border: `1px dashed ${C.border}`, lineHeight: 1.5 }}>
                Sin notas aún. Añádelas aquí o díselo a Greta 📓
              </div>
            )}
            {notes.map(note => (
              <div key={note.id} style={{ padding: "12px", borderRadius: "10px", background: C.accentGlow, border: `1px solid ${C.border}` }}>
                <div style={{ fontWeight: "bold", color: C.gold, fontSize: "13px", marginBottom: "2px" }}>{note.title}</div>
                <div style={{ fontSize: "11px", color: C.textMuted, marginBottom: "6px" }}>{note.date}</div>
                <div style={{ fontSize: "13px", lineHeight: 1.5 }}>{note.content}</div>
              </div>
            ))}
          </div>
        )}
 
        {/* LÍNEA DE TIEMPO */}
        {tab === "timeline" && (
          <div style={{ flex: 1, overflowY: "auto" }}>
            <div style={{ fontSize: "10px", color: C.textMuted, textTransform: "uppercase", letterSpacing: "1.5px", marginBottom: "12px" }}>Historial completo</div>
            {timeline.length === 0 && (
              <div style={{ color: C.textMuted, fontSize: "13px", padding: "12px", background: C.accentGlow, borderRadius: "8px", border: `1px dashed ${C.border}`, lineHeight: 1.5 }}>
                Aquí aparecerá todo ordenado en el tiempo 📅
              </div>
            )}
            <div style={{ position: "relative", paddingLeft: "20px" }}>
              {timeline.length > 0 && (
                <div style={{ position: "absolute", left: "6px", top: "8px", width: "2px", height: "calc(100% - 16px)", background: `linear-gradient(to bottom, ${C.accent}, transparent)` }} />
              )}
              {timeline.map(item => (
                <div key={item.id} style={{ position: "relative", marginBottom: "14px" }}>
                  <div style={{ position: "absolute", left: "-17px", top: "8px", width: "10px", height: "10px", borderRadius: "50%", background: item.type === "note" ? C.gold : item.done ? C.success : C.accent, boxShadow: `0 0 6px ${item.type === "note" ? C.gold : item.done ? C.success : C.accent}` }} />
                  <div style={{ padding: "10px 12px", borderRadius: "10px", background: item.done ? "transparent" : C.accentGlow, border: `1px solid ${C.border}`, opacity: item.done ? 0.5 : 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                      <div style={{ fontSize: "13px", fontWeight: "bold", color: item.type === "note" ? C.gold : C.text, textDecoration: item.done ? "line-through" : "none" }}>{item.icon} {item.title}</div>
                      <div style={{ fontSize: "10px", color: C.textMuted, flexShrink: 0 }}>{item.date}</div>
                    </div>
                    <div style={{ fontSize: "11px", color: C.textMuted, marginTop: "3px" }}>{item.description}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
 
      {/* CHAT PRINCIPAL */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: "680px", margin: "0 auto", padding: "0 28px" }}>
 
        {/* Header */}
        <div style={{ padding: "22px 0 18px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: "14px" }}>
          <GretaAvatar size={50} speaking={speaking} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: "bold", fontSize: "19px", letterSpacing: "0.3px" }}>Greta</div>
            <div style={{ fontSize: "12px", letterSpacing: "0.5px", transition: "color 0.3s",
              color: speaking ? C.accentBright : listening ? C.gold : loading ? C.textMuted : C.success }}>
              {speaking ? "🔊 hablando..." : listening ? "🎙️ escuchando..." : loading ? "escribiendo..." : "● en línea"}
            </div>
          </div>
          <button onClick={() => { setVoiceEnabled(!voiceEnabled); if (voiceEnabled) window.speechSynthesis?.cancel(); }} style={{
            padding: "8px 16px", borderRadius: "20px",
            border: `1px solid ${voiceEnabled ? C.accent : C.border}`,
            background: voiceEnabled ? `${C.accent}33` : "transparent",
            color: voiceEnabled ? C.accentBright : C.textMuted,
            cursor: "pointer", fontSize: "13px", fontFamily: "inherit", transition: "all 0.2s",
          }}>
            {voiceEnabled ? "🔊 Voz ON" : "🔇 Voz OFF"}
          </button>
        </div>
 
        {/* Mensajes */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 0", display: "flex", flexDirection: "column", gap: "14px" }}>
          {messages.map((msg, i) => (
            <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start", alignItems: "flex-end", gap: "10px" }}>
              {msg.role === "assistant" && <GretaAvatar size={32} />}
              <div style={{
                maxWidth: "72%", padding: "12px 16px",
                borderRadius: msg.role === "user" ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                background: msg.role === "user"
                  ? `linear-gradient(135deg, ${C.accent}, ${C.accentBright})`
                  : C.surface,
                border: msg.role === "user" ? "none" : `1px solid ${C.border}`,
                fontSize: "15px", lineHeight: 1.65,
                boxShadow: msg.role === "user" ? `0 4px 20px rgba(192,57,43,0.35)` : "none",
              }}>{msg.content}</div>
            </div>
          ))}
          {loading && (
            <div style={{ display: "flex", alignItems: "flex-end", gap: "10px" }}>
              <GretaAvatar size={32} />
              <div style={{ display: "flex", gap: "5px", padding: "14px 16px", background: C.surface, borderRadius: "18px 18px 18px 4px", border: `1px solid ${C.border}` }}>
                {[0,1,2].map(i => <div key={i} style={{ width: "7px", height: "7px", borderRadius: "50%", background: C.accent, animation: `bounce 1.2s ease-in-out ${i*0.2}s infinite` }} />)}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
 
        {/* Input */}
        <div style={{ padding: "14px 0 26px", borderTop: `1px solid ${C.border}`, display: "flex", gap: "10px", alignItems: "flex-end" }}>
          <button
            onMouseDown={startListening}
            onMouseUp={stopListening}
            onTouchStart={e => { e.preventDefault(); startListening(); }}
            onTouchEnd={e => { e.preventDefault(); stopListening(); }}
            title="Mantén pulsado para hablar"
            style={{
              width: "46px", height: "46px", borderRadius: "50%", border: "none",
              background: listening
                ? `linear-gradient(135deg, ${C.danger}, #dc2626)`
                : `linear-gradient(135deg, ${C.success}, #16a34a)`,
              cursor: "pointer", fontSize: "18px",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              boxShadow: listening ? `0 0 20px rgba(248,113,113,0.5)` : "none",
              transition: "all 0.15s",
              animation: listening ? "pulseRing 1s ease-in-out infinite" : "none",
            }}>🎙️</button>
 
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Escribe o mantén pulsado el micrófono..."
            rows={1}
            style={{
              flex: 1, background: C.surface,
              border: `1px solid ${input ? C.accent : C.border}`,
              borderRadius: "14px", padding: "13px 18px",
              color: C.text, fontSize: "15px", fontFamily: "inherit",
              resize: "none", outline: "none", lineHeight: 1.5, transition: "border-color 0.2s",
            }}
          />
 
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || loading}
            style={{
              width: "46px", height: "46px", borderRadius: "50%", border: "none",
              background: input.trim() && !loading ? `linear-gradient(135deg, ${C.accent}, ${C.accentBright})` : C.border,
              cursor: input.trim() && !loading ? "pointer" : "not-allowed",
              fontSize: "18px", display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0, transition: "all 0.2s",
              boxShadow: input.trim() && !loading ? `0 4px 15px rgba(192,57,43,0.4)` : "none",
            }}>→</button>
        </div>
      </div>
 
      <style>{`
        @keyframes bounce{0%,100%{transform:translateY(0);opacity:.4}50%{transform:translateY(-7px);opacity:1}}
        @keyframes slideDown{from{transform:translateX(-50%) translateY(-20px);opacity:0}to{transform:translateX(-50%) translateY(0);opacity:1}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
        @keyframes pulseRing{0%{box-shadow:0 0 0 0 rgba(248,113,113,0.4)}70%{box-shadow:0 0 0 10px rgba(248,113,113,0)}100%{box-shadow:0 0 0 0 rgba(248,113,113,0)}}
        textarea::-webkit-scrollbar{display:none}
        *{box-sizing:border-box}
      `}</style>
    </div>
  );
}
