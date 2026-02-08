"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

type QuestionType = "YES_NO" | "TEAM_PICK" | "SCORE_EXACT" | "SCORE_RANGE";

type Question = {
  id: number;
  text: string;
  type: QuestionType;
  points_hit: number;
  points_miss: number;
};

type OutcomeJson =
  | { value: boolean }
  | { team: "A" | "B" }
  | { teamA: number; teamB: number }
  | { bucket: "1-3" | "4-7" | "8-14" | "15+" };

export default function CumplimientoPage() {
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [questions, setQuestions] = useState<Question[]>([]);

  // ✅ DB: lo que realmente existe en Supabase (define status/contador)
  const [outcomesDb, setOutcomesDb] = useState<Record<number, OutcomeJson>>({});

  // ✅ Draft: lo que estás editando en UI (puede existir aunque no esté guardado)
  const [outcomesDraft, setOutcomesDraft] = useState<Record<number, OutcomeJson>>(
    {}
  );

  // Mensajes por pregunta
  const [savedMsg, setSavedMsg] = useState<Record<number, string>>({});

  // Nombre real de tu columna JSON en outcomes
  const OUTCOME_COLUMN = "result_json"; // Ajusta si cambia

  async function loadAll() {
    setLoading(true);
    setError(null);

    const { data: qData, error: qErr } = await supabase
      .from("questions")
      .select("id,text,type,points_hit,points_miss")
      .order("id", { ascending: true });

    if (qErr) {
      setError(qErr.message);
      setLoading(false);
      return;
    }

    const { data: oData, error: oErr } = await supabase
      .from("outcomes")
      .select(`question_id, ${OUTCOME_COLUMN}`);

    if (oErr) {
      setError(oErr.message);
      setLoading(false);
      return;
    }

    const dbMap: Record<number, OutcomeJson> = {};
    (oData ?? []).forEach((r: any) => {
      dbMap[r.question_id] = r[OUTCOME_COLUMN];
    });

    setQuestions((qData ?? []) as Question[]);
    setOutcomesDb(dbMap);

    // Para que al cargar se vea lo guardado en el formulario
    setOutcomesDraft(dbMap);

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  // ✅ Contador basado SOLO en DB
  const completedCount = useMemo(() => {
    return questions.filter((q) => outcomesDb[q.id] !== undefined).length;
  }, [questions, outcomesDb]);

  // ✅ Status basado SOLO en DB
  function isCaptured(qid: number) {
    return outcomesDb[qid] !== undefined;
  }

  function setOutcomeDraft(qid: number, value: OutcomeJson) {
    setOutcomesDraft((p) => ({ ...p, [qid]: value }));

    // limpia mensajes cuando cambias selección
    setSavedMsg((p) => {
      const copy = { ...p };
      delete copy[qid];
      return copy;
    });
  }

  async function saveOutcome(qid: number) {
    setError(null);

    const outcomeValue = outcomesDraft[qid];
    if (!outcomeValue) {
      setSavedMsg((p) => ({ ...p, [qid]: "Primero captura el resultado." }));
      return;
    }

    setSavingId(qid);
    setSavedMsg((p) => ({ ...p, [qid]: "Guardando..." }));

    const payload: any = { question_id: qid, [OUTCOME_COLUMN]: outcomeValue };

    const { error } = await supabase
      .from("outcomes")
      .upsert(payload, { onConflict: "question_id" });

    if (error) {
      console.error("Error upsert outcome:", error);
      setSavedMsg((p) => ({ ...p, [qid]: `Error: ${error.message}` }));
      setSavingId(null);
      return;
    }

    setSavedMsg((p) => ({ ...p, [qid]: "Guardado" }));
    await loadAll();
    setSavingId(null);
  }

  async function clearOutcome(qid: number) {
    setError(null);
    setSavingId(qid);
    setSavedMsg((p) => ({ ...p, [qid]: "Borrando..." }));

    // ✅ Pedimos que Supabase regrese las filas borradas para confirmar
    const { data, error } = await supabase
      .from("outcomes")
      .delete()
      .eq("question_id", qid)
      .select("question_id");

    if (error) {
      console.error("Error delete outcome:", error);
      setSavedMsg((p) => ({ ...p, [qid]: `Error: ${error.message}` }));
      setSavingId(null);
      return;
    }

    // ✅ Si no borró nada, lo decimos claramente
    const deletedCount = (data ?? []).length;
    if (deletedCount === 0) {
      setSavedMsg((p) => ({
        ...p,
        [qid]:
          "No se borró nada (0 filas). Esto suele ser RLS o que no existe ese registro en outcomes.",
      }));
      setSavingId(null);
      return;
    }

    setSavedMsg((p) => ({ ...p, [qid]: `Borrado (${deletedCount})` }));
    await loadAll();
    setSavingId(null);
  }

  if (loading) return <div style={{ padding: 20 }}>Cargando...</div>;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: 20 }}>
      <h1 style={{ fontSize: 26, fontWeight: 700 }}>
        Cumplimiento (Sección 3)
      </h1>

      <div style={{ marginTop: 8 }}>
        Preguntas con resultado capturado: <b>{completedCount}</b> /{" "}
        {questions.length}
      </div>

      {error && (
        <div
          style={{
            marginTop: 12,
            padding: 10,
            border: "1px solid #f3b6b6",
            background: "#fff5f5",
            borderRadius: 10,
            color: "crimson",
          }}
        >
          Error general: {error}
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        {questions.map((q) => {
          const msg = savedMsg[q.id];
          const captured = isCaptured(q.id);

          return (
            <div
              key={q.id}
              style={{
                border: "1px solid #ddd",
                borderRadius: 10,
                padding: 14,
                marginBottom: 12,
                background: captured ? "#f7fff7" : "white",
              }}
            >
              <div style={{ fontWeight: 700 }}>
                {q.id}. {q.text}
              </div>

              <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>
                Estado:{" "}
                <b style={{ color: captured ? "green" : "#555" }}>
                  {captured ? "CAPTURADA" : "PENDING"}
                </b>{" "}
                | Puntos si acierta: {q.points_hit} | si falla: {q.points_miss}
              </div>

              <div style={{ marginTop: 10 }}>
                {q.type === "YES_NO" && (
                  <div style={{ display: "flex", gap: 16 }}>
                    <label>
                      <input
                        type="radio"
                        name={`o-${q.id}`}
                        checked={(outcomesDraft[q.id] as any)?.value === true}
                        onChange={() => setOutcomeDraft(q.id, { value: true })}
                      />{" "}
                      Sí 
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`o-${q.id}`}
                        checked={(outcomesDraft[q.id] as any)?.value === false}
                        onChange={() => setOutcomeDraft(q.id, { value: false })}
                      />{" "}
                      No 
                    </label>
                  </div>
                )}

                {q.type === "TEAM_PICK" && (
                  <div style={{ display: "flex", gap: 16 }}>
                    <label>
                      <input
                        type="radio"
                        name={`o-${q.id}`}
                        checked={(outcomesDraft[q.id] as any)?.team === "A"}
                        onChange={() => setOutcomeDraft(q.id, { team: "A" })}
                      />{" "}
                      New England Patriots
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`o-${q.id}`}
                        checked={(outcomesDraft[q.id] as any)?.team === "B"}
                        onChange={() => setOutcomeDraft(q.id, { team: "B" })}
                      />{" "}
                      Seattle Seahawks
                    </label>
                  </div>
                )}

                {q.type === "SCORE_EXACT" && (
                  <div
                    style={{
                      display: "flex",
                      gap: 12,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      New England Patriots
                      <input
                        type="number"
                        min={0}
                        value={(outcomesDraft[q.id] as any)?.teamA ?? ""}
                        onChange={(e) =>
                          setOutcomeDraft(q.id, {
                            teamA: Number(e.target.value),
                            teamB: (outcomesDraft[q.id] as any)?.teamB ?? 0,
                          })
                        }
                        style={{
                          width: 90,
                          padding: 8,
                          border: "1px solid #ccc",
                          borderRadius: 8,
                        }}
                      />
                    </label>

                    <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      Seattle Seahawks
                      <input
                        type="number"
                        min={0}
                        value={(outcomesDraft[q.id] as any)?.teamB ?? ""}
                        onChange={(e) =>
                          setOutcomeDraft(q.id, {
                            teamA: (outcomesDraft[q.id] as any)?.teamA ?? 0,
                            teamB: Number(e.target.value),
                          })
                        }
                        style={{
                          width: 90,
                          padding: 8,
                          border: "1px solid #ccc",
                          borderRadius: 8,
                        }}
                      />
                    </label>
                  </div>
                )}

                {q.type === "SCORE_RANGE" && (
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                    {(["1-3", "4-7", "8-14", "15+"] as const).map((b) => (
                      <label key={b}>
                        <input
                          type="radio"
                          name={`o-${q.id}`}
                          checked={(outcomesDraft[q.id] as any)?.bucket === b}
                          onChange={() => setOutcomeDraft(q.id, { bucket: b })}
                        />{" "}
                        {b}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  marginTop: 12,
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  onClick={() => saveOutcome(q.id)}
                  disabled={savingId === q.id}
                >
                  {savingId === q.id ? "Guardando..." : "Guardar resultado"}
                </button>

                <button
                  type="button"
                  onClick={() => clearOutcome(q.id)}
                  disabled={savingId === q.id}
                >
                  Borrar resultado
                </button>

                {msg && (
                  <span
                    style={{
                      padding: "6px 10px",
                      borderRadius: 999,
                      fontSize: 12,
                      border: "1px solid #ddd",
                      background: msg.startsWith("Error") ? "#fff5f5" : "#f3f3f3",
                      color: msg.startsWith("Error") ? "crimson" : "#111",
                    }}
                  >
                    {msg}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
