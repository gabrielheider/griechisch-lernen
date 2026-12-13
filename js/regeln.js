// Die Regel hinter jeder Grammatikübung, kurz und auf Deutsch: „Worum geht es?“ auf der Startseite
// der Übung. Rein, ohne DOM. Schlüssel wie in grammatik.js (EXERCISES).
//
// kurz: ein bis zwei Sätze; tabelle: { kopf, zeilen } (optional); punkte: Merksätze;
// beispiele: griechischer Satz mit Übersetzung.

export const REGELN = {
  faelle: {
    kurz: 'Im Griechischen zeigt der Artikel, oft auch die Endung, welche Rolle ein Wort im Satz hat: wer etwas tut (Nominativ), wen oder was es trifft (Akkusativ), wem etwas gehört (Genitiv).',
    tabelle: {
      kopf: ['', 'maskulin', 'feminin', 'neutrum'],
      zeilen: [
        ['Nominativ (wer?)', 'ο δρόμος', 'η πόρτα', 'το παιδί'],
        ['Akkusativ (wen? was?)', 'τον δρόμο', 'την πόρτα', 'το παιδί'],
        ['Genitiv (wessen?)', 'του δρόμου', 'της πόρτας', 'του παιδιού'],
        ['Nominativ Plural', 'οι δρόμοι', 'οι πόρτες', 'τα παιδιά'],
        ['Akkusativ Plural', 'τους δρόμους', 'τις πόρτες', 'τα παιδιά'],
        ['Genitiv Plural', 'των δρόμων', 'των πορτών', 'των παιδιών'],
      ],
    },
    punkte: [
      'Maskulin verliert im Akkusativ das -ς: ο δρόμος → τον δρόμο.',
      'Neutrum ist im Nominativ und Akkusativ gleich.',
      'Nach Präpositionen (σε, από, με, για) steht der Akkusativ.',
      'Einen Dativ gibt es nicht. „Wem?“ heißt bei kurzen Pronomen Genitiv (μου δίνει – er gibt mir), bei Nomen σε + Akkusativ: στην αδερφή μου (meiner Schwester).',
      'Wörter auf -μα sind fast immer Neutrum: το διαμέρισμα, το πρόβλημα, το όνομα.',
      'Anrede (Vokativ): Wörter auf -ος enden meist auf -ε: κύριε! φίλε! Kurze Namen auf -ος enden auf -ο: Γιώργο! Νίκο! Bei -ας und -ης fällt nur das -ς weg: Κώστα! Γιάννη!',
    ],
    beispiele: [
      { el: 'Ο Νίκος ψάχνει τον δρόμο.', de: 'Nikos sucht den Weg.' },
      { el: 'Το σπίτι της αδερφής μου είναι μικρό.', de: 'Das Haus meiner Schwester ist klein.' },
    ],
  },
  adjektiv: {
    kurz: 'Das Adjektiv richtet sich wie der Artikel nach Geschlecht, Fall und Zahl des Nomens. Seine Endungen sind fast dieselben wie beim Nomen.',
    tabelle: {
      kopf: ['', 'maskulin', 'feminin', 'neutrum'],
      zeilen: [
        ['Nominativ', 'ο καλός', 'η καλή', 'το καλό'],
        ['Akkusativ', 'τον καλό', 'την καλή', 'το καλό'],
        ['Genitiv', 'του καλού', 'της καλής', 'του καλού'],
        ['Nominativ Plural', 'οι καλοί', 'οι καλές', 'τα καλά'],
        ['Akkusativ Plural', 'τους καλούς', 'τις καλές', 'τα καλά'],
        ['Genitiv Plural', 'των καλών', 'των καλών', 'των καλών'],
      ],
    },
    punkte: [
      'Endet der Stamm auf einen Vokal, hat das Feminin -α statt -η: ωραία, νέα, παλιά.',
      'πολύς, πολλή, πολύ (viel) passt sich an: πολλή δουλειά, πολύ κρασί, Mehrzahl πολλοί, πολλές, πολλά. πολλή und πολύ klingen gleich, nur die Schreibung unterscheidet sie. Als „sehr“ heißt es immer πολύ: πολύ καλά.',
      'Erst das Geschlecht des Nomens klären, dann den Fall: το διαμέρισμα ist Neutrum, also μικρό διαμέρισμα.',
    ],
    beispiele: [
      { el: 'Έχω έναν καλό φίλο.', de: 'Ich habe einen guten Freund.' },
      { el: 'Η μικρή πόρτα είναι ανοιχτή.', de: 'Die kleine Tür ist offen.' },
      { el: 'Η πόρτα του παλιού σπιτιού είναι μπλε.', de: 'Die Tür des alten Hauses ist blau.' },
    ],
  },
  aspekt: {
    kurz: 'Fast jedes Verb hat zwei Stämme (nicht είμαι, έχω, ξέρω). Der Präsensstamm (γράφ-) sagt: Es dauert oder wiederholt sich. Der Aoriststamm (γράψ-) sagt: einmal, fertig. Nach θα und να musst du dich jedes Mal entscheiden; im Deutschen gibt es diese Wahl nicht.',
    tabelle: {
      kopf: ['', 'einmal, abgeschlossen', 'immer wieder, andauernd'],
      zeilen: [
        ['Zukunft', 'θα γράψω', 'θα γράφω'],
        ['nach να', 'θέλω να γράψω', 'θέλω να γράφω'],
        ['Vergangenheit', 'έγραψα (Aorist)', 'έγραφα (Paratatikos)'],
        ['Befehl', 'γράψε', 'γράφε'],
      ],
    },
    punkte: [
      'Signalwörter für einmal: μια φορά, σε λίγο, ξαφνικά, αμέσως, επιτέλους.',
      'Signalwörter für immer wieder: κάθε μέρα, συχνά, πάντα, όλη μέρα, όταν ήμουν παιδί.',
      'Im Zweifel der Aoriststamm: Nach θα und να ist er im Alltag der Normalfall (θα σε πάρω τηλέφωνο, θέλω να φάω).',
      'Nach αρχίζω να, συνεχίζω να und σταματάω να steht immer der Präsensstamm.',
    ],
    beispiele: [
      { el: 'Αύριο θα σε πάρω τηλέφωνο.', de: 'Morgen rufe ich dich an.' },
      { el: 'Θα σε παίρνω τηλέφωνο κάθε μέρα.', de: 'Ich werde dich jeden Tag anrufen.' },
      { el: 'Χθες διάβασα ένα βιβλίο.', de: 'Gestern habe ich ein Buch gelesen.' },
      { el: 'Όταν ήμουν παιδί, διάβαζα πολύ.', de: 'Als Kind habe ich viel gelesen.' },
    ],
  },
  pronomen: {
    kurz: 'Die kurzen Pronomen stehen direkt vor dem Verb (το βλέπω – ich sehe es). Nur nach der Befehlsform stehen sie dahinter (δώσε μου – gib mir).',
    tabelle: {
      kopf: ['', 'wen? was? (Akkusativ)', 'wem? (Genitiv)'],
      zeilen: [
        ['ich', 'με', 'μου'],
        ['du', 'σε', 'σου'],
        ['er', 'τον', 'του'],
        ['sie', 'την', 'της'],
        ['es', 'το', 'του'],
        ['wir', 'μας', 'μας'],
        ['ihr', 'σας', 'σας'],
        ['sie (Mehrzahl)', 'τους (m.), τις (f.), τα (n.)', 'τους'],
      ],
    },
    punkte: [
      'Der deutsche Dativ (wem?) ist im Griechischen der Genitiv: μου δίνει = er gibt mir.',
      'Manche Verben haben im Deutschen den Dativ, im Griechischen aber den Akkusativ: βοηθάω, ευχαριστώ, ακολουθώ. „Ich helfe ihm“ = τον βοηθάω.',
      'Zwei Pronomen: wem vor was. μου το δίνει = er gibt es mir.',
      'Mit αρέσει steht die Person im Genitiv: μου αρέσει = mir gefällt.',
    ],
    beispiele: [
      { el: 'Την ξέρω καλά.', de: 'Ich kenne sie gut.' },
      { el: 'Του αρέσει ο καφές.', de: 'Ihm schmeckt der Kaffee.' },
      { el: 'Θα σου το πω αύριο.', de: 'Ich sage es dir morgen.' },
    ],
  },
  praep: {
    kurz: 'Nach Präpositionen steht der Akkusativ. Die häufigste, σε, verschmilzt mit dem Artikel: σε + τον = στον, σε + την = στην, σε + το = στο, in der Mehrzahl στους, στις, στα.',
    tabelle: {
      kopf: ['', 'Bedeutung', 'Beispiel'],
      zeilen: [
        ['σε', 'in, nach, zu, bei, an; um (Uhrzeit)', 'στο σπίτι, στην Αθήνα, στις πέντε'],
        ['από', 'von, aus, seit; als (Vergleich)', 'από την Αυστρία'],
        ['με', 'mit', 'με το λεωφορείο, με τον φίλο μου'],
        ['για', 'für; nach (Richtung); über', 'για σένα, για την Αθήνα'],
        ['χωρίς', 'ohne', 'χωρίς ζάχαρη'],
        ['μέχρι', 'bis', 'μέχρι το βράδυ'],
      ],
    },
    punkte: [
      'Länder und Städte haben den Artikel: στην Ελλάδα, στη Βιέννη, στο Λονδίνο.',
      'στην und την behalten das -ν vor Vokal und vor κ, π, τ, ξ, ψ, γκ, μπ, ντ, τσ, τζ; sonst στη, τη: στην πόλη, aber στη θάλασσα. τον und στον behalten das -ν immer.',
      'Ortsangaben aus zwei Teilen: mit σε stehen κοντά, δίπλα, μέσα, πάνω (πάνω στο τραπέζι – auf dem Tisch); mit από stehen κάτω, έξω, πίσω, απέναντι (κάτω από το τραπέζι). μπροστά geht mit beiden: μπροστά στο σπίτι. πάνω από heißt „über“: πάνω από το τραπέζι.',
    ],
    beispiele: [
      { el: 'Πάω στη δουλειά με το λεωφορείο.', de: 'Ich fahre mit dem Bus zur Arbeit.' },
      { el: 'Το βιβλίο είναι πάνω στο τραπέζι.', de: 'Das Buch liegt auf dem Tisch.' },
      { el: 'Είμαι από την Αυστρία.', de: 'Ich bin aus Österreich.' },
    ],
  },
};
