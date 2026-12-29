import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLang } from "../lib/lang";
import "./LearningSession.css";
import "./WordList.css";

const TEXT = {
  en: {
    title: "My Word List",
    subtitle: "Words you double-clicked across all your saved Learning Sessions.",
    loading: "Loading…",
    failed: "Failed to load. Is the server running?",
    empty: "No words saved yet. Save a Learning Session with highlighted words to start your list.",
    showNorwegian: "Show Norwegian",
    showEnglish: "Show English",
    fromSession: "From session:",
    practice: "Practice →",
    formsLoading: "Looking up forms…",
    formsFailed: "Couldn't load word forms.",
    noForms: "No inflected forms.",
    retry: "Retry",
    partsOfSpeech: { noun: "Noun", verb: "Verb", adjective: "Adjective", other: "" },
    formLabels: {
      gender: "Gender",
      indefiniteSingular: "Singular, indefinite (ubestemt)",
      definiteSingular: "Singular, definite (bestemt)",
      indefinitePlural: "Plural, indefinite (ubestemt)",
      definitePlural: "Plural, definite (bestemt)",
      infinitive: "Infinitive",
      present: "Present",
      preterite: "Past",
      presentPerfect: "Present perfect",
      masculine: "Masculine (en)",
      feminine: "Feminine (ei)",
      neuter: "Neuter (et)",
      plural: "Plural",
      definite: "Definite (bestemt)",
    },
  },
  no: {
    title: "Min ordliste",
    subtitle: "Ord du har dobbeltklikket på i alle dine lagrede læringsøkter.",
    loading: "Laster…",
    failed: "Kunne ikke laste. Kjører serveren?",
    empty: "Ingen ord lagret ennå. Lagre en læringsøkt med markerte ord for å starte listen din.",
    showNorwegian: "Vis norsk",
    showEnglish: "Vis engelsk",
    fromSession: "Fra økt:",
    practice: "Øv →",
    formsLoading: "Slår opp bøyning…",
    formsFailed: "Kunne ikke laste bøyningen.",
    noForms: "Ingen bøyningsformer.",
    retry: "Prøv igjen",
    partsOfSpeech: { noun: "Substantiv", verb: "Verb", adjective: "Adjektiv", other: "" },
    formLabels: {
      gender: "Kjønn",
      indefiniteSingular: "Entall, ubestemt",
      definiteSingular: "Entall, bestemt",
      indefinitePlural: "Flertall, ubestemt",
      definitePlural: "Flertall, bestemt",
      infinitive: "Infinitiv",
      present: "Presens",
      preterite: "Preteritum",
      presentPerfect: "Presens perfektum",
      masculine: "Hankjønn (en)",
      feminine: "Hunkjønn (ei)",
      neuter: "Intetkjønn (et)",
      plural: "Flertall",
      definite: "Bestemt",
    },
  },
};

interface SavedWord {
  id: number;
  word: string;
  definitionNo: string;
  definitionEn: string;
  sessionId: number;
  sessionTheme: string | null;
  createdAt: string;
}

type FormKey = keyof (typeof TEXT)["en"]["formLabels"];
type PartOfSpeech = "noun" | "verb" | "adjective" | "other";

interface WordForms {
  partOfSpeech: PartOfSpeech;
  forms: Partial<Record<FormKey, string>>;
}

// Which forms to show for each part of speech, in display order.
const FORM_ROWS: Record<PartOfSpeech, FormKey[]> = {
  noun: [
    "gender",
    "indefiniteSingular",
    "definiteSingular",
    "indefinitePlural",
    "definitePlural",
  ],
  verb: ["infinitive", "present", "preterite", "presentPerfect"],
  adjective: ["masculine", "feminine", "neuter", "plural", "definite"],
  other: [],
};

const ANNOTATION_COLORS = [
  "#e63946",
  "#f77f00",
  "#06a77d",
  "#0077b6",
  "#7209b7",
  "#588157",
  "#d62828",
  "#2a9d8f",
];

function colorForWord(word: string): string {
  let hash = 0;
  for (let i = 0; i < word.length; i++) {
    hash = (hash * 31 + word.charCodeAt(i)) | 0;
  }
  return ANNOTATION_COLORS[Math.abs(hash) % ANNOTATION_COLORS.length];
}

export default function WordList() {
  const { lang } = useLang();
  const t = TEXT[lang];
  const navigate = useNavigate();
  const [words, setWords] = useState<SavedWord[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [activeWord, setActiveWord] = useState<SavedWord | null>(null);
  const [showEnglish, setShowEnglish] = useState(false);
  // Forms by word id, kept so reopening a word doesn't repeat the AI call.
  const [formsById, setFormsById] = useState<
    Record<number, WordForms | "loading" | "failed">
  >({});

  useEffect(() => {
    fetch("/api/words")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => {
        setWords(data.words);
        setStatus("ready");
      })
      .catch(() => setStatus("failed"));
  }, []);

  const loadForms = (w: SavedWord) => {
    const existing = formsById[w.id];
    if (existing && existing !== "failed") return;
    setFormsById((prev) => ({ ...prev, [w.id]: "loading" }));
    fetch("/api/forms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: w.word, definition: w.definitionNo }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: WordForms) => setFormsById((prev) => ({ ...prev, [w.id]: data })))
      .catch(() => setFormsById((prev) => ({ ...prev, [w.id]: "failed" })));
  };

  const openWord = (w: SavedWord) => {
    setActiveWord(w);
    setShowEnglish(false);
    loadForms(w);
  };

  const renderForms = (w: SavedWord) => {
    const entry = formsById[w.id];
    if (!entry || entry === "loading") {
      return <p className="word-forms-note">{t.formsLoading}</p>;
    }
    if (entry === "failed") {
      return (
        <p className="word-forms-note">
          {t.formsFailed}{" "}
          <button className="word-forms-retry" onClick={() => loadForms(w)}>
            {t.retry}
          </button>
        </p>
      );
    }
    const rows = FORM_ROWS[entry.partOfSpeech].filter((key) => entry.forms[key]);
    if (rows.length === 0) return <p className="word-forms-note">{t.noForms}</p>;
    return (
      <table className="word-forms-table">
        <caption>{t.partsOfSpeech[entry.partOfSpeech]}</caption>
        <tbody>
          {rows.map((key) => (
            <tr key={key}>
              <th scope="row">{t.formLabels[key]}</th>
              <td lang="no">{entry.forms[key]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div className="word-list-page">
      <h2>{t.title}</h2>
      <p className="word-list-subtitle">{t.subtitle}</p>

      {status === "loading" && <p className="word-list-empty">{t.loading}</p>}
      {status === "failed" && (
        <p className="word-list-empty">{t.failed}</p>
      )}
      {status === "ready" && words.length === 0 && (
        <p className="word-list-empty">{t.empty}</p>
      )}

      {status === "ready" && words.length > 0 && (
        <div className="word-list-grid">
          {words.map((w) => (
            <button
              key={w.id}
              className="word-chip"
              style={{ borderBottomColor: colorForWord(w.word) }}
              onClick={() => openWord(w)}
            >
              <span>{w.word}</span>
            </button>
          ))}
        </div>
      )}

      {activeWord && (
        <div className="word-popup-backdrop" onClick={() => setActiveWord(null)}>
          <div
            className="annotation-card word-popup-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="annotation-header">
              <strong
                className="annotation-word"
                style={{ color: colorForWord(activeWord.word) }}
              >
                {activeWord.word}
              </strong>
              <button
                className="annotation-lang-toggle"
                onClick={() => setShowEnglish((v) => !v)}
                title={showEnglish ? t.showNorwegian : t.showEnglish}
              >
                {showEnglish ? "EN" : "NO"}
              </button>
              <button
                className="annotation-close"
                onClick={() => setActiveWord(null)}
              >
                &times;
              </button>
            </div>
            <div className="annotation-body">
              {showEnglish ? activeWord.definitionEn : activeWord.definitionNo}
            </div>
            <div className="word-forms">{renderForms(activeWord)}</div>
            <button
              className="word-popup-practice"
              onClick={() => navigate("/sentences", { state: { word: activeWord.word } })}
            >
              {t.practice}
            </button>
            {activeWord.sessionTheme && (
              <div className="word-popup-context">
                {t.fromSession} {activeWord.sessionTheme}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
