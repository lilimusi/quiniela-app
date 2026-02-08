"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type QuestionType = "YES_NO" | "TEAM_PICK" | "SCORE_EXACT" | "SCORE_RANGE";

type Question = {
  id: number;
  text: string;
  type: QuestionType;
};

type Participant = {
  id: number;
  name: string;
};

type Pick = {
  participant_id: number;
  question_id: number;
  answer_json: any;
};

type OutcomeRow = {
  question_id: number;
  result_json: any; // <- se ajusta con OUTCOME_COLUMN abajo
};

function labelForQuestionShort(q: Question) {
  const base = `${q.id}. ${q.text}`;
  return base.length > 80 ? base.slice(0, 80) + "…" : base;
}

function formatAnswer(q: Question, a: any) {
  if (a === undefined || a === null) return "—";

  switch (q.type) {
    case "YES_NO":
      return a.value === true ? "Sí" : "No";

    case "TEAM_PICK":
      return a.team === "A" ? "Pats" : a.team === "B" ? "Seahawks" : "—";

    case "SCORE_EXACT":
      if (typeof a.teamA === "number" && typeof a.teamB === "number") {
        return `Pats ${a.teamA} - ${a.teamB} Seahawks`;
      }
      return "—";

    case "SCORE_RANGE":
      return a.bucket ?? "—";

    default:
      return JSON.stringify(a);
  }
}

/**
 * Opciones sugeridas para el 2do combo según tipo.
 * - Para YES_NO / TEAM_PICK / SCORE_RANGE: opciones fijas (mejor UX).
 * - Para SCORE_EXACT: se generan desde los datos (top 50) porque puede ser infinito.
 */
function getSuggestedOptionsForType(q: Question): Array<{ key: string; label: string; value: any }> {
  switch (q.type) {
    case "YES_NO":
      return [
        { key: JSON.stringify({ value: true }), label: "Sí", value: { value: true } },
        { key: JSON.stringify({ value: false }), label: "No", value: { value: false } },
      ];
    case "TEAM_PICK":
      // Nota: tu captura usa A/B, aquí mostramos labels.
      return [
        { key: JSON.stringify({ team: "A" }), label: "Pats", value: { team: "A" } },
        { key: JSON.stringify({ team: "B" }), label: "Seahawks", value: { team: "B" } },
      ];
    case "SCORE_RANGE":
      return [
        { key: JSON.stringify({ bucket: "1-3" }), label: "1-3", value: { bucket: "1-3" } },
        { key: JSON.stringify({ bucket: "4-7" }), label: "4-7", value: { bucket: "4-7" } },
        { key: JSON.stringify({ bucket: "8-14" }), label: "8-14", value: { bucket: "8-14" } },
        { key: JSON.stringify({ bucket: "15+" }), label: "15+", value: { bucket: "15+" } },
      ];
    default:
      return [];
  }
}

/** Comparación “smart” por tipo */
function isCorrect(q: Question, answer: any, outcome: any) {
  if (!outcome) return null; // pending

  switch (q.type) {
    case "YES_NO":
      return answer?.value === outcome?.value;

    case "TEAM_PICK":
      return answer?.team === outcome?.team;

    case "SCORE_EXACT":
      return answer?.teamA === outcome?.teamA && answer?.teamB === outcome?.teamB;

    case "SCORE_RANGE":
      return answer?.bucket === outcome?.bucket;

    default:
      // fallback: comparación profunda por JSON
      try {
        return JSON.stringify(answer) === JSON.stringify(outcome);
      } catch {
        return false;
      }
  }
}

function cardStyle(status: "pending" | "hit" | "miss") {
  if (status === "hit") {
    return { bg: "#f1fff1", border: "#b7f0b7", badgeBg: "#dbffdb", badgeText: "#145a14" };
  }
  if (status === "miss") {
    return { bg: "#fff1f1", border: "#f0b7b7", badgeBg: "#ffdada", badgeText: "#7a1010" };
  }
  return { bg: "#f7f7f7", border: "#e5e5e5", badgeBg: "#efefef", badgeText: "#333" };
}

function badgeFor(status: "pending" | "hit" | "miss") {
  if (status === "hit") return { icon: "✔", label: "Coincide" };
  if (status === "miss") return { icon: "✖", label: "No coincide" };
  return { icon: "⏳", label: "Pendiente" };
}

export default function ResultadosPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [picks, setPicks] = useState<Pick[]>([]);

  // ✅ NUEVO: outcomes desde DB
  const [outcomesByQid, setOutcomesByQid] = useState<Record<number, any>>({});

  // filtro por nombre (izquierda)
  const [filterName, setFilterName] = useState("");

  // participante seleccionado (opcional)
  const [selectedParticipantId, setSelectedParticipantId] = useState<number | null>(null);

  // filtros por pregunta / opción
  const [selectedQuestionId, setSelectedQuestionId] = useState<number | "ALL">("ALL");
  const [selectedOptionKey, setSelectedOptionKey] = useState<string>("ALL");

  // 👇 Nombre real de tu columna en outcomes
  const OUTCOME_COLUMN = "result_json"; // ajusta si cambia

  async function loadAll() {
    setLoading(true);
    setError(null);

    const { data: qData, error: qErr } = await supabase
      .from("questions")
      .select("id,text,type")
      .order("id", { ascending: true });

    if (qErr) {
      setError(qErr.message);
      setLoading(false);
      return;
    }

    const { data: partData, error: pErr } = await supabase
      .from("participants")
      .select("id,name")
      .order("name", { ascending: true });

    if (pErr) {
      setError(pErr.message);
      setLoading(false);
      return;
    }

    const { data: picksData, error: pkErr } = await supabase
      .from("picks")
      .select("participant_id,question_id,answer_json");

    if (pkErr) {
      setError(pkErr.message);
      setLoading(false);
      return;
    }

    // ✅ NUEVO: outcomes
    const { data: oData, error: oErr } = await supabase
      .from("outcomes")
      .select(`question_id, ${OUTCOME_COLUMN}`);

    if (oErr) {
      setError(oErr.message);
      setLoading(false);
      return;
    }

    const qArr = (qData ?? []) as Question[];
    const pArr = (partData ?? []) as Participant[];
    const pkArr = (picksData ?? []) as Pick[];

    // outcomes map
    const omap: Record<number, any> = {};
    (oData ?? []).forEach((r: any) => {
      omap[r.question_id] = r[OUTCOME_COLUMN];
    });

    setQuestions(qArr);
    setParticipants(pArr);
    setPicks(pkArr);
    setOutcomesByQid(omap);

    // Selecciona el primero por default si aún no hay selección
    if (pArr.length > 0 && selectedParticipantId === null) {
      setSelectedParticipantId(pArr[0].id);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const questionsById = useMemo(() => {
    const m = new Map<number, Question>();
    questions.forEach((q) => m.set(q.id, q));
    return m;
  }, [questions]);

  const participantsFiltered = useMemo(() => {
    const f = filterName.trim().toLowerCase();
    if (!f) return participants;
    return participants.filter((p) => p.name.toLowerCase().includes(f));
  }, [participants, filterName]);

  // Mapa: participantId -> (questionId -> answer_json)
  const picksByParticipant = useMemo(() => {
    const map = new Map<number, Map<number, any>>();
    for (const pk of picks) {
      if (!map.has(pk.participant_id)) map.set(pk.participant_id, new Map());
      map.get(pk.participant_id)!.set(pk.question_id, pk.answer_json);
    }
    return map;
  }, [picks]);

  const selectedQuestion = useMemo(() => {
    if (selectedQuestionId === "ALL") return null;
    return questionsById.get(selectedQuestionId) ?? null;
  }, [selectedQuestionId, questionsById]);

  // Opciones del 2do combo (dependen de la pregunta elegida)
  const optionList = useMemo(() => {
    if (!selectedQuestion) return [];

    const suggested = getSuggestedOptionsForType(selectedQuestion);
    if (suggested.length > 0) return suggested;

    const unique = new Map<string, any>();
    for (const pk of picks) {
      if (pk.question_id !== selectedQuestion.id) continue;
      const key = JSON.stringify(pk.answer_json);
      if (!unique.has(key)) unique.set(key, pk.answer_json);
      if (unique.size >= 50) break;
    }

    const arr = Array.from(unique.entries()).map(([key, value]) => ({
      key,
      label: formatAnswer(selectedQuestion, value),
      value,
    }));

    arr.sort((a, b) => a.label.localeCompare(b.label));
    return arr;
  }, [selectedQuestion, picks]);

  // Cuando cambia pregunta, resetea opción
  useEffect(() => {
    setSelectedOptionKey("ALL");
  }, [selectedQuestionId]);

  // Participantes "en foco"
  const focusedParticipants = useMemo(() => {
    if (selectedParticipantId === null) return participantsFiltered;
    const found = participantsFiltered.find((p) => p.id === selectedParticipantId);
    if (found) return [found];
    const alt = participants.find((p) => p.id === selectedParticipantId);
    return alt ? [alt] : participantsFiltered;
  }, [selectedParticipantId, participantsFiltered, participants]);

  // Vista 1 pregunta: rows con status
  const oneQuestionRows = useMemo(() => {
    if (!selectedQuestion) return [];

    const q = selectedQuestion;
    const outcome = outcomesByQid[q.id]; // puede ser undefined => pending

    const rows = focusedParticipants.map((p) => {
      const ans = picksByParticipant.get(p.id)?.get(q.id);

      const correctness = isCorrect(q, ans, outcome); // true/false/null
      const status: "pending" | "hit" | "miss" =
        correctness === null ? "pending" : correctness ? "hit" : "miss";

      return {
        participantId: p.id,
        name: p.name,
        answer: ans,
        answerLabel: formatAnswer(q, ans),
        answerKey: ans === undefined || ans === null ? "" : JSON.stringify(ans),
        status,
      };
    });

    if (selectedOptionKey !== "ALL") {
      return rows.filter((r) => r.answerKey === selectedOptionKey);
    }

    return rows;
  }, [selectedQuestion, focusedParticipants, picksByParticipant, selectedOptionKey, outcomesByQid]);

  if (loading) return <div style={{ padding: 20 }}>Cargando resultados…</div>;

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: 20 }}>
      <h1 style={{ fontSize: 26, fontWeight: 700 }}>Resultados (Sección 2)</h1>

      <div style={{ marginTop: 12, display: "flex", gap: 12, flexWrap: "wrap" }}>
        <a href="/captura">Captura</a>
        <a href="/cumplimiento">Cumplimiento</a>
        <a href="/marcador">Marcador</a>
        <button type="button" onClick={loadAll}>
          Actualizar
        </button>
      </div>

      {error && (
        <div
          style={{
            marginTop: 12,
            padding: 10,
            borderRadius: 10,
            background: "#fff5f5",
            border: "1px solid #f3b6b6",
            color: "crimson",
          }}
        >
          Error: {error}
        </div>
      )}

      {/* filtros por pregunta */}
      <div
        style={{
          marginTop: 16,
          border: "1px solid #ddd",
          borderRadius: 12,
          padding: 12,
          display: "grid",
          gridTemplateColumns: "1fr 320px",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Filtrar por pregunta</div>

          <select
            value={selectedQuestionId}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedQuestionId(v === "ALL" ? "ALL" : Number(v));
            }}
            style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ccc" }}
          >
            <option value="ALL">Todas las preguntas (vista completa)</option>
            {questions.map((q) => (
              <option key={q.id} value={q.id}>
                {labelForQuestionShort(q)}
              </option>
            ))}
          </select>

          <div style={{ fontSize: 12, opacity: 0.75, marginTop: 6 }}>
            Si eliges una pregunta, abajo se muestra solo esa pregunta para los participantes en foco.
          </div>
        </div>

        <div>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Filtrar por respuesta</div>

          <select
            value={selectedOptionKey}
            onChange={(e) => setSelectedOptionKey(e.target.value)}
            disabled={!selectedQuestion}
            style={{
              width: "100%",
              padding: 10,
              borderRadius: 10,
              border: "1px solid #ccc",
              opacity: selectedQuestion ? 1 : 0.55,
            }}
          >
            <option value="ALL">{selectedQuestion ? "Todas las respuestas" : "Elige una pregunta primero"}</option>
            {optionList.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>

          <div style={{ fontSize: 12, opacity: 0.75, marginTop: 6 }}>
            Este combo se activa al seleccionar una pregunta.
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 16, marginTop: 16 }}>
        {/* Lista de participantes */}
        <div style={{ border: "1px solid #ddd", borderRadius: 10, padding: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Participantes</div>

          <input
            placeholder="Filtrar por nombre…"
            value={filterName}
            onChange={(e) => setFilterName(e.target.value)}
            style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ccc" }}
          />

          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => setSelectedParticipantId(null)}>
              Ver todos los filtrados
            </button>
            <button
              type="button"
              onClick={() => {
                if (participantsFiltered.length > 0) setSelectedParticipantId(participantsFiltered[0].id);
              }}
            >
              Seleccionar primero
            </button>
          </div>

          <div style={{ marginTop: 10, maxHeight: 520, overflow: "auto" }}>
            {participantsFiltered.length === 0 && <div style={{ padding: 10, opacity: 0.7 }}>No hay coincidencias.</div>}

            {participantsFiltered.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedParticipantId(p.id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "10px 12px",
                  marginTop: 8,
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: p.id === selectedParticipantId ? "#111" : "white",
                  color: p.id === selectedParticipantId ? "white" : "#111",
                  cursor: "pointer",
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* Panel derecho */}
        <div style={{ border: "1px solid #ddd", borderRadius: 10, padding: 12 }}>
          {/* VISTA 1 PREGUNTA */}
          {selectedQuestion ? (
            <>
              <div style={{ fontWeight: 700, marginBottom: 10 }}>
                Resultados por pregunta: {selectedQuestion.id}. {selectedQuestion.text}
              </div>

              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 10 }}>
                Participantes en foco:{" "}
                {selectedParticipantId === null ? `${participantsFiltered.length} (todos los filtrados)` : "1 (seleccionado)"}
              </div>

              <div style={{ border: "1px solid #eee", borderRadius: 12, overflow: "hidden" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 260px",
                    padding: 12,
                    fontWeight: 800,
                    borderBottom: "1px solid #eee",
                  }}
                >
                  <div>Participante</div>
                  <div>Respuesta</div>
                </div>

                {oneQuestionRows.length === 0 ? (
                  <div style={{ padding: 12, opacity: 0.7 }}>No hay resultados con esos filtros.</div>
                ) : (
                  oneQuestionRows.map((r) => {
                    const s = cardStyle(r.status);
                    const b = badgeFor(r.status);

                    return (
                      <div
                        key={r.participantId}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 260px",
                          padding: 12,
                          borderTop: "1px solid #f6f6f6",
                          background: s.bg,
                        }}
                      >
                        <div style={{ fontWeight: 800 }}>
                          {r.name}{" "}
                          <span
                            style={{
                              marginLeft: 8,
                              padding: "4px 8px",
                              borderRadius: 999,
                              fontSize: 12,
                              border: `1px solid ${s.border}`,
                              background: s.badgeBg,
                              color: s.badgeText,
                              fontWeight: 800,
                            }}
                          >
                            {b.icon} {b.label}
                          </span>
                        </div>
                        <div style={{ fontWeight: 800 }}>{r.answerLabel}</div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            /* VISTA COMPLETA (un participante) */
            <>
              <div style={{ fontWeight: 700, marginBottom: 10 }}>
                {selectedParticipantId === null
                  ? "Vista completa: selecciona un participante para ver su quiniela"
                  : `Respuestas de: ${participants.find((p) => p.id === selectedParticipantId)?.name ?? "Participante"}`}
              </div>

              {selectedParticipantId === null ? (
                <div style={{ padding: 10, opacity: 0.7 }}>Selecciona un participante en la lista de la izquierda.</div>
              ) : (
                <div>
                  {questions.map((q) => {
                    const ans = picksByParticipant.get(selectedParticipantId)?.get(q.id);
                    const outcome = outcomesByQid[q.id]; // undefined => pending
                    const correctness = isCorrect(q, ans, outcome); // true/false/null

                    const status: "pending" | "hit" | "miss" =
                      correctness === null ? "pending" : correctness ? "hit" : "miss";

                    const s = cardStyle(status);
                    const b = badgeFor(status);

                    return (
                      <div
                        key={q.id}
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          border: `1px solid ${s.border}`,
                          marginBottom: 10,
                          background: s.bg,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                          <div style={{ fontWeight: 800 }}>
                            {q.id}. {q.text}
                          </div>

                          <span
                            style={{
                              padding: "5px 10px",
                              borderRadius: 999,
                              fontSize: 12,
                              border: `1px solid ${s.border}`,
                              background: s.badgeBg,
                              color: s.badgeText,
                              fontWeight: 900,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {b.icon} {b.label}
                          </span>
                        </div>

                        <div style={{ marginTop: 6 }}>
                          <span style={{ opacity: 0.75 }}>Respuesta: </span>
                          <span style={{ fontWeight: 900 }}>{formatAnswer(q, ans)}</span>
                        </div>

                        <div style={{ marginTop: 4, fontSize: 12, opacity: 0.75 }}>
                          Resultado oficial: <b>{outcome ? formatAnswer(q, outcome) : "— (pendiente)"}</b>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
