export type TabContent = {
  description: string;
};

// Description spécifique par produit
export const productDescriptions: Record<string, string> = {
  essentiel: `Le Filet Essentiel est notre modèle classique et intemporel. Pensé pour les cavaliers qui recherchent un bridon fiable, bien construit, à un prix sincère.

Le cuir pleine fleur utilisé est sélectionné pour sa souplesse dès la première utilisation et sa capacité à développer une belle patine avec le temps. La muserolle française classique assure un contact doux et uniforme sur le chanfrein. Les éléments argentés apportent une touche sobre et élégante, tout en garantissant une finition robuste et durable.

L'Essentiel convient à tous les chevaux et toutes les disciplines : dressage, saut d'obstacles, équitation de loisir. C'est le choix de ceux qui veulent bien faire, sans se perdre dans le superflu.`,

  signature: `Le Filet Signature est la pièce maîtresse de notre collection. Il est né d'une idée simple : offrir plus de confort au cheval, sans jamais perdre l'élégance ni la précision du filet.

Sa têtière anatomique incurvée libère la zone de la nuque et des oreilles, afin de réduire les points de pression sur les zones sensibles. Sa muserolle rembourrée, d'une épaisseur de 2,5 à 3 cm, répartit le contact de manière plus douce et protège le chanfrein des frottements.

Pensé pour les chevaux sensibles, les jeunes chevaux ou les cavaliers attentifs au confort de leur monture, le Signature réunit technicité, sobriété et exigence dans un filet anatomique élégant.`,

  fusion: `Le Filet Fusion est notre modèle le plus polyvalent. Il reprend les bases anatomiques du Signature — têtière incurvée, fermeture côté gauche, rênes caoutchouc incluses — et y ajoute une muserolle à triple attache interchangeable sans outil.

Épaisse, ovale ou rectangulaire : trois formes de contact pour trois sensibilités différentes. La première répartit la pression sur une large surface. La seconde affine le contact sur le chanfrein. La troisième offre un maintien précis et ciblé. On change en quelques secondes, sans défaire le filet.

Le browband anatomique large — 5,5 cm — est conçu pour répartir la pression sur tout le front du cheval sans créer de point de tension. C'est une pièce pensée pour les chevaux qui réagissent aux frontaux classiques, ou pour ceux dont la morphologie demande plus de surface d'appui.

Le Fusion convient aux cavaliers qui travaillent plusieurs chevaux aux morphologies différentes, ou qui cherchent un bridon qui évoluera avec leur pratique sans devoir en racheter un.`,
};

/* Bouclerie par modèle (information fournie par Elekka). Le Signature associe acier
   inoxydable et laiton : ne jamais le présenter comme entièrement en inox. */
export const BOUCLERIE: Record<string, string> = {
  signature: "Acier inoxydable et laiton, finition argentée.",
};
const DEFAULT_BOUCLERIE = "Acier inoxydable, finition argentée.";

/** Onglet « Composition » adapté au modèle */
export function compositionFor(slug: string): string {
  return sharedTabs.composition.replace("{{BOUCLERIE}}", BOUCLERIE[slug] ?? DEFAULT_BOUCLERIE);
}

// Contenu identique pour tous les produits
export const sharedTabs = {
  taille: `**Full ou Cob ?**

Le Full est la taille la plus courante pour les chevaux de selle standards et les chevaux de sport, généralement à partir d'environ 1,65 m au garrot : Selle Français, KWPN, Hanovrien, Lusitanien, etc.

Le Cob convient davantage aux poneys D, petits chevaux, chevaux fins ou morphologies plus compactes, généralement jusqu'à environ 1,65 m au garrot.

En cas de doute entre deux tailles, le Full reste souvent le choix le plus sûr pour un cheval standard. Les modèles Elekka sont ajustables sur plusieurs crans afin de s'adapter à différentes morphologies.

**Comment choisir ?**

Reportez-vous principalement à la hauteur au garrot de votre cheval, mais tenez aussi compte de la morphologie de sa tête (fine ou forte) et de son gabarit général (cheval compact ou grand modèle).

Si votre cheval se situe à la limite entre deux tailles, nous recommandons de choisir la taille supérieure afin de garder une marge de réglage confortable.

Vous n'êtes pas sûr ? Écrivez-nous à elekka.sellier@gmail.com avec la race, la hauteur au garrot et quelques photos de votre cheval. Nous vous répondrons sous 48 h.`,

  composition: `**Cuir**

Pleine fleur, pleine épaisseur de peau. C'est la couche supérieure de la peau, la plus dense, la plus résistante, celle qui se bonifie à l'usage. Elle est sélectionnée pour sa souplesse naturelle dès le premier contact et sa capacité à développer une patine propre au fil des années.

**Rembourrage** (modèles Signature et Fusion)

Mousse haute densité gainée de cuir. Épaisseur de 2,5 à 3 cm sur la muserolle. Elle répartit la pression sur une surface plus large et protège le chanfrein des frottements répétés.

**Éléments métalliques**

{{BOUCLERIE}} Résistant à l'humidité, à la transpiration et à l'usure. Chaque boucle, anneau et attache est sélectionné pour sa solidité sur le long terme.

**Rênes offertes** (avec chaque filet)

Cuir pleine fleur avec grip caoutchouc intégré. Prise en main sûre et précise par tous les temps, sans alourdir le contact.

**Dimensions**

Frontal : environ 43 cm (Full) — environ 41 cm (Cob).
Tous les modèles sont réglables sur plusieurs crans pour s'adapter à différentes morphologies.`,

  entretien: `**Entretien du cuir**

Le cuir pleine fleur est une matière vivante. Pour conserver sa souplesse, son éclat et sa tenue dans le temps, un entretien régulier est recommandé.

**Après chaque utilisation**

Nettoyez votre filet avec une éponge légèrement humide et un savon glycériné adapté au cuir. Ce geste permet de retirer les traces de poussière, de transpiration et d'humidité, tout en préservant la souplesse naturelle du cuir.

**Une à deux fois par mois**

Appliquez un baume nourrissant sur cuir propre à l'aide d'un chiffon doux ou d'une éponge propre. Le baume aide à hydrater le cuir en profondeur et à conserver son confort d'utilisation au fil du temps.

**Une à deux fois par an**

Vous pouvez utiliser une huile pour cuir afin d'assouplir davantage les parties les plus sèches. Appliquez-la avec parcimonie, au pinceau, puis laissez le cuir absorber naturellement avant utilisation.

**Conseil**

Évitez de stocker votre filet dans un endroit humide, en plein soleil ou près d'une source de chaleur. Après nettoyage, laissez-le sécher à température ambiante, puis rangez-le dans un endroit sec et aéré.`,
};
