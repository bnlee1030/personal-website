/* Places: the countries on the Blog page's map, and (later) trip pages.

   To add a country: copy a line in `visited` and change it.
     id     – the country's ISO number (look it up on
              https://en.wikipedia.org/wiki/ISO_3166-1_numeric). Keep the quotes
              and leading zeros, e.g. Austria is "040".
     name   – how it's written on the page.
     region – which line of the list it goes on. A new region name makes a
              new line; lines appear in the order of REGION_ORDER below.

   To add a trip page: add an entry to `trips` (see the example in the comment).
   Its countries become clickable on the map, and the trip gets its own page
   at bnlee.com/trip/<slug>. After adding one, run
   node tools/build-pages.mjs so the trip gets its own page for search engines.
*/
window.PLACES = {
  REGION_ORDER: ["North America", "Caribbean", "South America", "Europe", "Asia", "Africa", "Oceania"],

  visited: [
    { id: "840", name: "United States", region: "North America" },
    { id: "124", name: "Canada", region: "North America" },

    { id: "214", name: "Dominican Republic", region: "Caribbean" },
    { id: "533", name: "Aruba", region: "Caribbean" },

    { id: "218", name: "Ecuador", region: "South America" },
    { id: "604", name: "Peru", region: "South America" },

    { id: "826", name: "United Kingdom", region: "Europe" },
    { id: "620", name: "Portugal", region: "Europe" },
    { id: "724", name: "Spain", region: "Europe" },
    { id: "250", name: "France", region: "Europe" },
    { id: "276", name: "Germany", region: "Europe" },
    { id: "756", name: "Switzerland", region: "Europe" },
    { id: "380", name: "Italy", region: "Europe" },
    { id: "040", name: "Austria", region: "Europe" },
    { id: "203", name: "Czechia", region: "Europe" },
    { id: "348", name: "Hungary", region: "Europe" },
    { id: "616", name: "Poland", region: "Europe" },
    { id: "300", name: "Greece", region: "Europe" },

    { id: "392", name: "Japan", region: "Asia" },
    { id: "410", name: "South Korea", region: "Asia" },
    { id: "344", name: "Hong Kong", region: "Asia" },
  ],

  trips: [
    /* Example (remove the slashes and stars to use it):
    {
      slug: "japan-2025",                 // the page address: bnlee.com/trip/japan-2025
      title: "Two weeks in Japan",
      date: "April 2025",
      countries: ["392"],                 // ids from the list above
      summary: "Tokyo, Kyoto and the Kiso Valley on foot.",
      body: [
        "First paragraph of the write-up.",
        "Second paragraph.",
      ],
      photos: [
        { src: "assets/trips/japan-2025/kyoto.jpg", caption: "Kyoto in the rain" },
      ],
    },
    */
  ],
};
