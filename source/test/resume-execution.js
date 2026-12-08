const r = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
const rd = r.data.resultData;
console.log("Erreur globale:", rd.error ? rd.error.message : "aucune");
for (const [nom, runs] of Object.entries(rd.runData)) {
  const err = runs.find(x => x.error);
  const n = runs.reduce((a, x) => a + ((x.data?.main||[]).flat().filter(Boolean).length), 0);
  console.log(`${nom.padEnd(36)} runs=${runs.length} items=${n}${err ? " ERREUR: " + err.error.message : ""}`);
}
console.log("\n=== JOURNAL ===");
for (const run of rd.runData["Journal"] || []) for (const it of run.data.main[0]) {
  const j = it.json;
  console.log(`- ${j.De} | ${j.Objet}\n  ${j["Catégorie"]} / ${j.Confiance} → ${j["Décision"]}\n  Raisons: ${j.Raisons}\n  Action: ${j["Action BLG proposée (non exécutée)"]}\n  Brouillon: ${String(j["Brouillon de réponse"]).replace(/\n/g," ⏎ ").slice(0,200)}\n  Outlook: ${j.Outlook}\n`);
}
