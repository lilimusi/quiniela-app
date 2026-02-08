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

// Ajusta si en tu tabla picks la columna no se llama answer_json
type PickRow = {
  participant_id: number;
  question_id: number;
  answer_json: any;
  participants?: { name: string } | null;
};

// Ajusta si en tu tabla outcomes la columna no se llama outcome_json
type OutcomeRow = {
  question_id: number;
  result_json: any;
};

// ✅ Cambia esto si tu columna real se llama distinto
const OUTCOME_COLUMN = "result_json"; // por ejemplo "outcome" o "result_json"

function isCorrect(q: Question, pick: any, outcome: any): boolean {
  if (!pick || outcome === undefined || outcome === null) return false;

  switch (q.type) {
    case "YES_NO":
      return pick.value === outcome.value;

    case "TEAM_PICK":
      return pick.team === outcome.team;

    case "SCORE_EXACT":
      return pick.teamA === outcome.teamA && pick.teamB === outcome.teamB;

    case "SCORE_RANGE":
      return pick.bucket === outcome.bucket;

    default:
      return false;
  }
}

export default function MarcadorPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [picks, setPicks] = useState<PickRow[]>([]);
  const [outcomes, setOutcomes] = useState<any[]>([]);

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

    // Traemos picks + nombre del participante (relación)
    const { data: pData, error: pErr } = await supabase
      .from("picks")
      .select("participant_id,question_id,answer_json,participants(name)");

    if (pErr) {
      setError(pErr.message);
      setLoading(false);
      return;
    }

    // Traemos outcomes usando el nombre real de la columna
    const { data: oData, error: oErr } = await supabase
      .from("outcomes")
      .select(`question_id, ${OUTCOME_COLUMN}`);

    if (oErr) {
      setError(oErr.message);
      setLoading(false);
      return;
    }

    setQuestions((qData ?? []) as Question[]);
    setPicks((pData ?? []) as unknown as PickRow[]);
    setOutcomes(oData ?? []);

    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  const scoreboard = useMemo(() => {
    // Mapas rápidos
    const questionById = new Map<number, Question>();
    questions.forEach((q) => questionById.set(q.id, q));

    const outcomeByQ = new Map<number, any>();
    outcomes.forEach((r: any) => {
      outcomeByQ.set(r.question_id, r[OUTCOME_COLUMN]);
    });

    // scores: name -> {points, scoredQuestions, correct}
    const scores = new Map<
      string,
      { points: number; scoredQuestions: number; correct: number }
    >();

    for (const pr of picks) {
      const q = questionById.get(pr.question_id);
      if (!q) continue;

      const outcome = outcomeByQ.get(q.id);

      // ✅ Regla clave: si NO hay outcome todavía, NO cuenta (ni hit ni miss)
      if (outcome === undefined || outcome === null) continue;

      const pickAnswer = pr.answer_json;

      // ✅ Si el participante no contestó esa pregunta, NO cuenta
      if (pickAnswer === undefined || pickAnswer === null) continue;

      const name = pr.participants?.name ?? `ID ${pr.participant_id}`;

      if (!scores.has(name)) {
        scores.set(name, { points: 0, scoredQuestions: 0, correct: 0 });
      }

      const s = scores.get(name)!;
      s.scoredQuestions += 1;

      const ok = isCorrect(q, pickAnswer, outcome);

      if (ok) {
        s.points += q.points_hit;
        s.correct += 1;
      } else {
        s.points += q.points_miss;
      }
    }

    // Convertimos a array y ordenamos
    const arr = Array.from(scores.entries()).map(([name, v]) => ({
      name,
      points: v.points,
      scoredQuestions: v.scoredQuestions,
      correct: v.correct,
    }));

    arr.sort((a, b) => b.points - a.points);
    return arr;
  }, [questions, picks, outcomes]);

  const outcomesCount = useMemo(() => {
    const set = new Set<number>();
    outcomes.forEach((r: any) => set.add(r.question_id));
    return set.size;
  }, [outcomes]);

  if (loading) return <div style={{ padding: 20 }}>Cargando marcador…</div>;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: 20 }}>
      <h1 style={{ fontSize: 26, fontWeight: 700 }}>Marcador en vivo (Sección 4)</h1>

      <div style={{ marginTop: 10, display: "flex", gap: 12, flexWrap: "wrap" }}>
        <a href="/captura">Captura</a>
        <a href="/resultados">Resultados</a>
        <a href="/cumplimiento">Cumplimiento</a>
        <button type="button" onClick={loadAll}>Actualizar</button>
      </div>

      <div style={{ marginTop: 10 }}>
        Outcomes capturados: <b>{outcomesCount}</b> / {questions.length}
        <div style={{ fontSize: 12, opacity: 0.75 }}>
          Nota: preguntas sin outcome todavía NO suman ni restan puntos.
        </div>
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
          Error: {error}
        </div>
      )}

      <div style={{ marginTop: 16, border: "1px solid #ddd", borderRadius: 10, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px", fontWeight: 700, padding: 12, borderBottom: "1px solid #eee" }}>
          <div>Participante</div>
          <div>Puntos</div>
          <div>Aciertos</div>
        </div>

        {scoreboard.length === 0 ? (
          <div style={{ padding: 12, opacity: 0.7 }}>
            Aún no hay puntos calculables. Captura al menos un outcome en /cumplimiento.
          </div>
        ) : (
          scoreboard.map((r, idx) => (
            <div
              key={r.name}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 140px 140px",
                padding: 12,
                borderTop: "1px solid #f6f6f6",
                background: idx === 0 ? "#f7fff7" : "white",
              }}
            >
              <div style={{ fontWeight: 700 }}>
                {idx + 1}. {r.name}
              </div>
              <div style={{ fontWeight: 700 }}>{r.points}</div>
              <div>
                {r.correct} / {r.scoredQuestions}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
