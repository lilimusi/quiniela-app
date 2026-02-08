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

type AnswerJson =
  | { value: boolean }
  | { team: "A" | "B" }
  | { teamA: number; teamB: number }
  | { bucket: "1-3" | "4-7" | "8-14" | "15+" };

export default function CapturaPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, AnswerJson>>({});

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("questions")
        .select("id,text,type,points_hit,points_miss")
        .order("id", { ascending: true });

      if (error) {
        setError(error.message);
      } else {
        setQuestions((data ?? []) as Question[]);
      }
      setLoading(false);
    })();
  }, []);

  const allAnswered = useMemo(() => {
    if (!name.trim()) return false;
    return questions.every((q) => answers[q.id] !== undefined);
  }, [name, questions, answers]);

  function setYesNo(id: number, value: boolean) {
    setAnswers((p) => ({ ...p, [id]: { value } }));
  }

  function setTeamPick(id: number, team: "A" | "B") {
    setAnswers((p) => ({ ...p, [id]: { team } }));
  }

  function setScoreExact(id: number, teamA: number, teamB: number) {
    setAnswers((p) => ({ ...p, [id]: { teamA, teamB } }));
  }

  function setScoreRange(
    id: number,
    bucket: "1-3" | "4-7" | "8-14" | "15+"
  ) {
    setAnswers((p) => ({ ...p, [id]: { bucket } }));
  }

  async function save() {
    setError(null);
    if (!allAnswered) {
      setError("Debes poner tu nombre y contestar todas las preguntas.");
      return;
    }

    setSaving(true);

    const { data: participant, error: pErr } = await supabase
      .from("participants")
      .upsert({ name }, { onConflict: "name" })
      .select("id")
      .single();

    if (pErr) {
      setError(pErr.message);
      setSaving(false);
      return;
    }

    const rows = questions.map((q) => ({
      participant_id: participant.id,
      question_id: q.id,
      answer_json: answers[q.id],
    }));

    const { error: aErr } = await supabase
      .from("picks")
      .upsert(rows, { onConflict: "participant_id,question_id" });

    if (aErr) setError(aErr.message);
    else alert("Respuestas guardadas ✅");

    setSaving(false);
  }

  if (loading) return <div style={{ padding: 20 }}>Cargando…</div>;
  if (error) return <div style={{ padding: 20, color: "crimson" }}>{error}</div>;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 20 }}>
      <h1 style={{ fontSize: 26, fontWeight: 700 }}>Captura de Quiniela</h1>

      <div style={{ marginTop: 16 }}>
        <label style={{ fontWeight: 600 }}>Nombre</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{
            width: "100%",
            padding: 10,
            border: "1px solid #ccc",
            borderRadius: 8,
          }}
        />
      </div>

      <div style={{ marginTop: 24 }}>
        {questions.map((q) => (
          <div
            key={q.id}
            style={{
              border: "1px solid #ddd",
              borderRadius: 10,
              padding: 14,
              marginBottom: 12,
            }}
          >
            <strong>
              {q.id}. {q.text}
            </strong>

            <div style={{ marginTop: 10 }}>
              {q.type === "YES_NO" && (
                <div style={{ display: "flex", gap: 20 }}>
                  <label>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={(answers[q.id] as any)?.value === true}
                      onChange={() => setYesNo(q.id, true)}
                    />{" "}
                    Sí
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={(answers[q.id] as any)?.value === false}
                      onChange={() => setYesNo(q.id, false)}
                    />{" "}
                    No
                  </label>
                </div>
              )}

              {q.type === "TEAM_PICK" && (
                <div style={{ display: "flex", gap: 20 }}>
                  <label>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={(answers[q.id] as any)?.team === "A"}
                      onChange={() => setTeamPick(q.id, "A")}
                    />{" "}
                    New England Patriots
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={(answers[q.id] as any)?.team === "B"}
                      onChange={() => setTeamPick(q.id, "B")}
                    />{" "}
                    Seattle Seahawks
                  </label>
                </div>
              )}

              {q.type === "SCORE_EXACT" && (
                <div style={{ display: "flex", gap: 12 }}>
                  <input
                    type="number"
                    placeholder="New England Patriots"
                    value={(answers[q.id] as any)?.teamA ?? ""}
                    onChange={(e) =>
                      setScoreExact(
                        q.id,
                        Number(e.target.value),
                        (answers[q.id] as any)?.teamB ?? 0
                      )
                    }
                  />
                  <input
                    type="number"
                    placeholder="Seattle Seahawks"
                    value={(answers[q.id] as any)?.teamB ?? ""}
                    onChange={(e) =>
                      setScoreExact(
                        q.id,
                        (answers[q.id] as any)?.teamA ?? 0,
                        Number(e.target.value)
                      )
                    }
                  />
                </div>
              )}

              {q.type === "SCORE_RANGE" && (
                <div style={{ display: "flex", gap: 16 }}>
                  {["1-3", "4-7", "8-14", "15+"].map((b) => (
                    <label key={b}>
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={(answers[q.id] as any)?.bucket === b}
                        onChange={() =>
                          setScoreRange(
                            q.id,
                            b as "1-3" | "4-7" | "8-14" | "15+"
                          )
                        }
                      />{" "}
                      {b}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <button
        onClick={save}
        disabled={!allAnswered || saving}
        style={{
  padding: "12px 20px",
  fontSize: 16,
  borderRadius: 10,
  background: !allAnswered || saving ? "#999" : "#111",
  color: "#fff",
  border: "none",
  cursor: !allAnswered || saving ? "not-allowed" : "pointer",
  opacity: !allAnswered || saving ? 0.6 : 1,
}}

      >
        {saving ? "Guardando…" : "Guardar quiniela"}
      </button>
    </div>
  );
}
