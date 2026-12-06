import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listDomains } from "../../api/domains";
import { getFollows, saveFollows } from "../../api/follows";

function toggle(list, id) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export default function MySubjects() {
  const [domains, setDomains] = useState([]);
  const [domainIds, setDomainIds] = useState([]);
  const [themeIds, setThemeIds] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([listDomains(), getFollows()])
      .then(([d, f]) => {
        setDomains(d.data);
        setDomainIds(f.data.domainIds);
        setThemeIds(f.data.themeIds);
        setLoaded(true);
      })
      .catch(() => setError("Impossible de charger vos matières."));
  }, []);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await saveFollows({ domainIds, themeIds });
      setMessage("Vos matières suivies sont enregistrées.");
    } catch (err) {
      setError(err.response?.data?.error || "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded && !error) return <p className="muted">Chargement…</p>;

  return (
    <div>
      <span className="eyebrow">Mes matières</span>
      <h1>Matières et thématiques suivies</h1>
      <p className="muted">
        Votre question du jour est choisie parmi ces matières, et vos tests rapides les utilisent par défaut.
        Suivre une matière inclut toutes ses thématiques ; cochez des thématiques seules pour cibler davantage.
      </p>

      {error && <p className="alert alert--error">{error}</p>}
      {message && <p className="alert alert--success">{message}</p>}

      {domains.map((d) => {
        const followed = domainIds.includes(d.id);
        return (
          <div className="card" key={d.id}>
            <div className="card__head">
              <h3>{d.name}</h3>
              <button
                type="button"
                className="chip"
                aria-pressed={followed}
                onClick={() => setDomainIds(toggle(domainIds, d.id))}
              >
                {followed ? "Matière suivie ✓" : "Suivre la matière"}
              </button>
            </div>
            {d.themes.length === 0 ? (
              <p className="muted">Aucune thématique.</p>
            ) : (
              <div className="chips" aria-label={`Thématiques de ${d.name}`}>
                {d.themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="chip"
                    aria-pressed={followed || themeIds.includes(t.id)}
                    disabled={followed}
                    onClick={() => setThemeIds(toggle(themeIds, t.id))}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div className="quiz-actions">
        <Link to="/">← Tableau de bord</Link>
        <button type="button" className="primary" onClick={handleSave} disabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}
