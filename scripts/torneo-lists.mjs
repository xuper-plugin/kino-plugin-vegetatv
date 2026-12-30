// Listas curadas del Inicio "El torneo" (scripts/gen-torneo.mjs). Solo datos.
// Cartas: `words` = palabras clave de TMDB, `company` = productora; `ids` = paradas fijas, en su orden; `only` = la carta es
// exactamente `ids`. `art` = película o colección de TMDB cuyo fondo va en la carta, y `pos` su object-position (los del dibujo);
// sin `art`, el fondo de la parada más votada que el servidor tenga, centrado.
const carta = (id, title, titleEn, extra) => ({ id, title, titleEn, pos: "50%", ids: [], ...extra });

export const THEMES = [
  carta("t-torneos", "Torneos y peleas", "Tournaments and fights", { art: "movie/480530", pos: "30%", only: true, 
    ids: [1366, 1885, 11690, 10222, 14756, 45317, 312221, 480530, 677179, 1286656] }),
  carta("t-robos", "Robos y atracos", "Heists", { art: "movie/161", pos: "70%", words: "10051" }),
  carta("t-espias", "Espías", "Spies", { art: "movie/37724", pos: "78%", words: "470" }),
  carta("t-samurais", "Samuráis", "Samurai", { art: "movie/64686", pos: "50%", words: "1462" }),
  carta("t-monstruos", "Monstruos gigantes", "Giant monsters", { art: "movie/399566", pos: "66%", words: "161791|11100" }),
  carta("t-zombis", "Zombis", "Zombies", { art: "movie/72190", pos: "60%", words: "12377" }),
  carta("t-espacio", "En el espacio", "In space", { art: "movie/157336", pos: "72%", words: "9882" }),
  carta("t-mafia", "Mafia", "Mafia", { art: "movie/238", pos: "50%", words: "10391" }),
  carta("t-carreras", "Autos y carreras", "Cars and racing", { art: "movie/96721", pos: "80%", words: "830|10039" }),
  carta("t-vampiros", "Vampiros", "Vampires", { art: "movie/36647", pos: "50%", words: "3133" }),
  carta("t-superheroes", "Superhéroes", "Superheroes", { art: "collection/86311", pos: "34%", words: "9715" }),
  carta("t-dinosaurios", "Dinosaurios", "Dinosaurs", { art: "collection/328", pos: "50%", words: "12616" }),
  carta("t-reales", "Hechos reales", "True stories", { art: "movie/597", pos: "40%", words: "9672" }),
  carta("t-sobrevivir", "Sobrevivir", "Survival", { art: "movie/76341", pos: "40%", words: "10349" }),
  carta("t-tiempo", "Viajes en el tiempo", "Time travel", { art: "collection/264", pos: "50%", words: "4379" }),
];

export const STUDIOS = [
  carta("e-ghibli", "Studio Ghibli", "Studio Ghibli", { art: "movie/129", pos: "55%", company: "10342" }),
  carta("e-pixar", "Pixar", "Pixar", { art: "movie/9806", pos: "50%", company: "3" }),
  carta("e-dc", "DC", "DC", { art: "movie/414906", pos: "50%", company: "128064|9993" }),
  carta("e-marvel", "Marvel", "Marvel", { art: "collection/86311", pos: "34%", company: "420" }),
  carta("e-dreamworks", "DreamWorks", "DreamWorks", { company: "521" }),
  carta("e-a24", "A24", "A24", { company: "41077" }),
];

export const PEOPLE = [
  ["Stallone", 16483], ["Jackie Chan", 18897], ["Van Damme", 15111], ["Statham", 976],
  ["Arnold", 1100], ["Jet Li", 1336], ["Donnie Yen", 1341], ["Michelle Yeoh", 1620],
  ["Keanu Reeves", 6384], ["Charlize Theron", 6885],
].map(([name, person]) => ({ id: "a-" + person, name, person }));

// Colecciones de TMDB, en orden de pantalla: [id, es, en, object-position de su fondo]. A estas se suman las de los estrenos que el servidor tenga.
export const SAGAS = [
  [1241, "Harry Potter", "Harry Potter", "62%"], [9485, "Rápidos y furiosos", "Fast & Furious", "40%"], [10, "Star Wars", "Star Wars", "60%"],
  [87359, "Misión: Imposible", "Mission: Impossible", "62%"], [328, "Jurassic Park", "Jurassic Park", "50%"],
  [295, "Piratas del Caribe", "Pirates of the Caribbean", "52%"], [86311, "Avengers", "Avengers", "34%"], [404609, "John Wick", "John Wick", "50%"],
  [264, "Volver al futuro", "Back to the Future", "50%"], [726871, "Duna", "Dune", "30%"], [119, "El señor de los anillos", "The Lord of the Rings"],
  [121938, "El hobbit", "The Hobbit"], [131635, "Los juegos del hambre", "The Hunger Games"], [556, "Spider-Man", "Spider-Man"],
  [1575, "Rocky", "Rocky"], [5039, "Rambo", "Rambo"], [84, "Indiana Jones", "Indiana Jones"], [528, "Terminator", "Terminator"],
  [2344, "Matrix", "The Matrix"], [8091, "Alien", "Alien"], [748, "X-Men", "X-Men"], [10194, "Toy Story", "Toy Story"],
  [2150, "Shrek", "Shrek"], [8354, "La era de hielo", "Ice Age"], [77816, "Kung Fu Panda", "Kung Fu Panda"],
  [86066, "Mi villano favorito", "Despicable Me"], [89137, "Cómo entrenar a tu dragón", "How to Train Your Dragon"],
  [31562, "Jason Bourne", "Jason Bourne"], [8650, "Transformers", "Transformers"], [33514, "Crepúsculo", "Twilight"],
  [1570, "Duro de matar", "Die Hard"], [313086, "El conjuro", "The Conjuring"], [8864, "Destino final", "Final Destination"],
  [17255, "Resident Evil", "Resident Evil"],
  // Sin nombre fijo: lo pone TMDB.
  ...[131292, 131295, 131296, 284433, 531241, 573436, 453993, 448150, 422834, 558216, 263, 120794, 645, 399, 553717, 544669, 14740, 87118,
    185103, 9888, 656, 402074, 228446, 256322, 2602, 91361, 9735, 8581, 2326, 173710, 87096, 720879, 495527, 86055, 8945, 135483, 523855,
    304, 90306, 14890, 86119, 2806, 4246, 230, 535313, 34055, 1709, 2980, 115575].map((id) => [id]),
];

// Tipos de anime de la fila de fichas. `query` va a discover/<kind>.
export const ANIME_TYPES = [
  { id: "peleas", title: "Peleas", titleEn: "Fights", kind: "tv", query: { with_genres: "16,10759" } },
  { id: "fantasia", title: "Fantasía", titleEn: "Fantasy", kind: "tv", query: { with_genres: "16,10765" } },
  { id: "deportes", title: "Deportes", titleEn: "Sports", kind: "tv", query: { with_genres: "16", with_keywords: "6075" } },
  { id: "peliculas", title: "Películas", titleEn: "Movies", kind: "movie", query: { with_genres: "16" } },
];

// Canales en vivo, por preferencia; uno por marca: [patrón, nombre, numerado, lo que NO es ese canal]. Se comparan sin acentos
// ni letras raras (NFKD). A los numerados se les suma su número: "ESPN 2".
export const CHANNELS = [
  [/\bespn\b/i, "ESPN", true, /extra|premium|plus|\+/i],
  [/\bfox\s*sports?\b/i, "Fox Sports", true, /premium/i],
  [/\btnt\s*sports?\b/i, "TNT Sports", true],
  [/\bwin\s*sports?\b/i, "Win Sports", true],
  [/\bd\s?sports\b/i, "DSports", true],
  [/\bcaracol\b/i, "Caracol"],
  [/\brcn\b/i, "RCN"],
  [/\blas\s*estrellas\b/i, "Las Estrellas"],
  [/\bazteca\b/i, "TV Azteca"],
  [/\bhbo\b/i, "HBO", false, /family|\b2\b|plus|\+|signature|\bpop\b|xtreme|mundi|comedy|avances/i],
  [/\bcartoon\s*network\b/i, "Cartoon Network"],
  [/\bamc\b/i, "AMC", false, /break/i],
  [/\bdiscovery\b/i, "Discovery", false, /h\s*&\s*h|home|\bid\b|investigation|kids|familia|turbo|science|theater|world/i],
  [/\bdisney\b/i, "Disney Channel", false, /\bjr\b|junior|\bxd\b|plus|\+/i],
];
