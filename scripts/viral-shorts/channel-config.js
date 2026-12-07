export const CHANNEL_PROFILES = {
  "3N": {
    key: "3N",
    channelName: "3n",
    genre: "islamic",
    visualStyle: "3d-cinematic-animation",
    strictVisualStyle: "true",
    searchQueries: [
      "renungan Islam Indonesia",
      "motivasi Islami Indonesia",
      "kisah inspiratif Islam",
      "ujian hidup dalam Islam",
      "hikmah kehidupan Islami",
      "sedekah dan keikhlasan",
      "sabar dan tawakal",
      "motivasi kehidupan bahasa Indonesia"
    ],
    editorialBrief: "Renungan Islam, motivasi Islami, kisah inspiratif, hikmah kehidupan, sabar, ikhlas, tawakal, sedekah, dan ujian hidup. Utamakan nilai yang akurat; jangan mengarang ayat atau hadis."
  },
  "RC": {
    key: "RC",
    channelName: "Ruang Cerita Indonesia",
    genre: "mystery",
    visualStyle: "cinematic-3d",
    strictVisualStyle: "false",
    searchQueries: [
      "cerita horor Indonesia",
      "misteri Indonesia",
      "urban legend Indonesia",
      "tempat angker Indonesia",
      "kisah misteri malam",
      "kejadian aneh Indonesia",
      "legenda mistis Nusantara",
      "cerita seram bahasa Indonesia"
    ],
    editorialBrief: "Cerita horor, misteri, urban legend, legenda mistis Nusantara, tempat angker, dan kejadian aneh. Bedakan fakta, legenda, kesaksian, dan dramatisasi; jangan mengklaim fiksi sebagai kisah nyata."
  }
};

export function resolveChannel(value = "3N") {
  const key = String(value || "3N").trim().toUpperCase();
  const profile = CHANNEL_PROFILES[key];
  if (!profile) throw new Error("TARGET_CHANNEL harus 3N atau RC; diterima: " + key);
  return profile;
}
