import { useEffect, useState } from "react";
import { getDailyQuestion, answerDailyQuestion } from "../api/follows";

export default function DailyQuestionCard() {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    getDailyQuestion()
      .then((res) => setData(res.data))
      .catch(() => setError("Impossible de charger la question du jour."));
  }, []);

  async function handleAnswer(e) {
    e.preventDefault();
    if (!selected) return;
    setSending(true);
    setError(null);
    try {
      const res = await answerDailyQuestion(selected);
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.error || "Réponse non enregistrée.");
      if (err.response?.status === 409) {
        getDailyQuestion().then((res) => setData(res.data)).catch(() => {});
      }
    } finally {
      setSending(false);
    }
  }

  if (error && !data) return <div className="card daily"><p className="muted">{error}</p></div>;
  if (!data) return <div className="card daily"><p className="muted">Chargement…</p></div>;

  const { stats, question, result, answered } = data;

  return (
    <div className="card daily">
      <div className="card__head">
        <div>
          <span className="eyebrow">Question du jour</span>
          {question && (
            <p className="muted daily__meta">
              {[question.domain, question.theme, question.level].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        <div className="daily__streak" title="Jours consécutifs avec une réponse">
          <strong>{stats.currentStreak}</strong> jour{stats.currentStreak > 1 ? "s" : ""} d'affilée
          <span className="muted"> · record {stats.bestStreak}</span>
        </div>
      </div>

      {!data.available ? (
        <p className="muted">Aucune question validée n'est disponible pour le moment. Revenez bientôt.</p>
      ) : (
        <form onSubmit={handleAnswer}>
          <p className="daily__statement">{question.statement}</p>
          <div className="options">
            {question.options.map((o) => {
              const isCorrect = answered && result.correctOptionIds.includes(o.id);
              const isWrongPick = answered && result.selectedOptionId === o.id && !result.isCorrect;
              const cls = ["option", !answered && selected === o.id ? "is-selected" : "", isCorrect ? "is-correct" : "", isWrongPick ? "is-wrong" : ""]
                .filter(Boolean)
                .join(" ");
              return (
                <label key={o.id} className={cls}>
                  <input
                    type="radio"
                    name="daily"
                    value={o.id}
                    checked={answered ? result.selectedOptionId === o.id : selected === o.id}
                    disabled={answered}
                    onChange={() => setSelected(o.id)}
                  />
                  <span>{o.label}</span>
                </label>
              );
            })}
          </div>

          {error && <p className="alert alert--error">{error}</p>}

          {answered ? (
            <div className={`alert ${result.isCorrect ? "alert--success" : "alert--error"}`}>
              <strong>{result.isCorrect ? "Bonne réponse !" : "Mauvaise réponse."}</strong>
              {result.explanation && <p className="daily__explain">{result.explanation}</p>}
              <p className="muted">Revenez demain pour une nouvelle question.</p>
            </div>
          ) : (
            <button type="submit" className="primary" disabled={!selected || sending}>
              {sending ? "Envoi…" : "Valider ma réponse"}
            </button>
          )}
        </form>
      )}
      <p className="muted daily__foot">
        Cette question ne consomme pas votre quota. {stats.totalAnswered > 0 && `${stats.totalCorrect}/${stats.totalAnswered} réussies au total.`}
      </p>
    </div>
  );
}
