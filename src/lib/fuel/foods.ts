export type CatalogFood = {
  id: string;
  /** Canonical (English) name. Stored on fuel entries; localize with `foodDisplayName`. */
  name: string;
  /** Spanish (LatAm) display name. */
  nameEs: string;
  aliases: string[];
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  grams: number;
};

/** Default servings. Text logging matches aliases; unmatched words stay editable. */
export const FOOD_CATALOG: CatalogFood[] = [
  { id: "egg", name: "Egg", nameEs: "Huevo", aliases: ["egg", "eggs", "huevo", "huevos"], kcal: 78, protein: 6, carbs: 1, fat: 5, grams: 50 },
  { id: "egg-whites", name: "Egg whites", nameEs: "Claras de huevo", aliases: ["egg white", "egg whites", "clara", "claras", "claras de huevo"], kcal: 52, protein: 11, carbs: 1, fat: 0, grams: 100 },
  { id: "greek-yogurt", name: "Greek yogurt", nameEs: "Yogur griego", aliases: ["greek yogurt", "yogurt", "yogur", "yogur griego", "yogurt griego"], kcal: 100, protein: 17, carbs: 6, fat: 1, grams: 170 },
  { id: "cottage", name: "Cottage cheese", nameEs: "Queso cottage", aliases: ["cottage cheese", "cottage", "requeson", "requesón"], kcal: 110, protein: 13, carbs: 5, fat: 5, grams: 120 },
  { id: "milk", name: "Milk", nameEs: "Leche", aliases: ["milk", "leche"], kcal: 122, protein: 8, carbs: 12, fat: 5, grams: 240 },
  { id: "whey", name: "Protein shake", nameEs: "Batido de proteína", aliases: ["protein shake", "whey", "shake", "proteina", "proteína", "batido de proteina", "batido de proteína"], kcal: 120, protein: 24, carbs: 3, fat: 2, grams: 30 },
  { id: "chicken", name: "Chicken breast", nameEs: "Pechuga de pollo", aliases: ["chicken breast", "chicken", "pollo", "pechuga", "pechuga de pollo"], kcal: 165, protein: 31, carbs: 0, fat: 4, grams: 100 },
  { id: "turkey", name: "Turkey", nameEs: "Pavo", aliases: ["turkey", "pavo"], kcal: 135, protein: 30, carbs: 0, fat: 1, grams: 100 },
  { id: "beef", name: "Lean beef", nameEs: "Carne de res magra", aliases: ["beef", "steak", "res", "carne", "bistec", "bife"], kcal: 180, protein: 26, carbs: 0, fat: 8, grams: 100 },
  { id: "salmon", name: "Salmon", nameEs: "Salmón", aliases: ["salmon", "salmón"], kcal: 208, protein: 20, carbs: 0, fat: 13, grams: 100 },
  { id: "tuna", name: "Tuna", nameEs: "Atún", aliases: ["tuna", "atun", "atún"], kcal: 110, protein: 25, carbs: 0, fat: 1, grams: 100 },
  { id: "shrimp", name: "Shrimp", nameEs: "Camarones", aliases: ["shrimp", "prawns", "camaron", "camarón", "camarones"], kcal: 99, protein: 24, carbs: 0, fat: 1, grams: 100 },
  { id: "tofu", name: "Tofu", nameEs: "Tofu", aliases: ["tofu"], kcal: 144, protein: 17, carbs: 3, fat: 9, grams: 150 },
  { id: "rice", name: "Rice", nameEs: "Arroz blanco", aliases: ["rice", "white rice", "arroz", "arroz blanco"], kcal: 205, protein: 4, carbs: 45, fat: 0, grams: 150 },
  { id: "brown-rice", name: "Brown rice", nameEs: "Arroz integral", aliases: ["brown rice", "arroz integral"], kcal: 215, protein: 5, carbs: 45, fat: 2, grams: 150 },
  { id: "oats", name: "Oats", nameEs: "Avena en hojuelas", aliases: ["oats", "oatmeal", "avena"], kcal: 150, protein: 5, carbs: 27, fat: 3, grams: 40 },
  { id: "bread", name: "Toast", nameEs: "Pan tostado", aliases: ["toast", "bread", "pan", "tostada", "tostadas"], kcal: 80, protein: 3, carbs: 14, fat: 1, grams: 30 },
  { id: "pasta", name: "Pasta", nameEs: "Pasta", aliases: ["pasta", "fideos", "espagueti", "spaghetti"], kcal: 220, protein: 8, carbs: 43, fat: 1, grams: 150 },
  { id: "potato", name: "Potato", nameEs: "Papa", aliases: ["potato", "potatoes", "papa", "papas", "patata", "patatas"], kcal: 160, protein: 4, carbs: 37, fat: 0, grams: 180 },
  { id: "sweet-potato", name: "Sweet potato", nameEs: "Batata", aliases: ["sweet potato", "camote", "boniato", "batata"], kcal: 112, protein: 2, carbs: 26, fat: 0, grams: 130 },
  { id: "banana", name: "Banana", nameEs: "Banano", aliases: ["banana", "bananas", "platano", "plátano", "platanos", "plátanos"], kcal: 105, protein: 1, carbs: 27, fat: 0, grams: 118 },
  { id: "apple", name: "Apple", nameEs: "Manzana", aliases: ["apple", "manzana"], kcal: 95, protein: 0, carbs: 25, fat: 0, grams: 180 },
  { id: "berries", name: "Berries", nameEs: "Frutos rojos", aliases: ["berries", "blueberries", "strawberries", "fresas", "frutos rojos", "arandanos", "arándanos"], kcal: 50, protein: 1, carbs: 12, fat: 0, grams: 80 },
  { id: "orange", name: "Orange", nameEs: "Naranja", aliases: ["orange", "naranja"], kcal: 62, protein: 1, carbs: 15, fat: 0, grams: 130 },
  { id: "broccoli", name: "Broccoli", nameEs: "Brócoli", aliases: ["broccoli", "brocoli", "brócoli"], kcal: 55, protein: 4, carbs: 11, fat: 1, grams: 150 },
  { id: "spinach", name: "Spinach", nameEs: "Espinaca", aliases: ["spinach", "espinaca", "espinacas"], kcal: 20, protein: 2, carbs: 3, fat: 0, grams: 80 },
  { id: "salad", name: "Salad", nameEs: "Ensalada", aliases: ["salad", "greens", "ensalada", "verduras"], kcal: 40, protein: 2, carbs: 6, fat: 1, grams: 100 },
  { id: "avocado", name: "Avocado", nameEs: "Aguacate", aliases: ["avocado", "aguacate", "palta"], kcal: 160, protein: 2, carbs: 9, fat: 15, grams: 100 },
  { id: "olive-oil", name: "Olive oil", nameEs: "Aceite de oliva", aliases: ["olive oil", "oil", "aceite", "aceite de oliva"], kcal: 120, protein: 0, carbs: 0, fat: 14, grams: 14 },
  { id: "almonds", name: "Almonds", nameEs: "Almendras", aliases: ["almonds", "almond", "almendra", "almendras"], kcal: 170, protein: 6, carbs: 6, fat: 15, grams: 28 },
  { id: "peanut-butter", name: "Peanut butter", nameEs: "Mantequilla de maní", aliases: ["peanut butter", "pb", "crema de cacahuate", "mantequilla de mani", "mantequilla de maní"], kcal: 190, protein: 7, carbs: 7, fat: 16, grams: 32 },
  { id: "cheese", name: "Cheese", nameEs: "Queso", aliases: ["cheese", "queso"], kcal: 110, protein: 7, carbs: 1, fat: 9, grams: 28 },
  { id: "beans", name: "Beans", nameEs: "Frijoles", aliases: ["beans", "black beans", "frijoles", "frijol", "porotos"], kcal: 130, protein: 8, carbs: 23, fat: 1, grams: 120 },
  { id: "lentils", name: "Lentils", nameEs: "Lentejas", aliases: ["lentils", "lentejas"], kcal: 140, protein: 10, carbs: 24, fat: 1, grams: 120 },
  { id: "quinoa", name: "Quinoa", nameEs: "Quinua", aliases: ["quinoa", "quinua"], kcal: 180, protein: 7, carbs: 32, fat: 3, grams: 150 },
  { id: "tortilla", name: "Tortilla", nameEs: "Tortilla", aliases: ["tortilla", "wrap"], kcal: 140, protein: 4, carbs: 24, fat: 4, grams: 50 },
  { id: "rice-cake", name: "Rice cakes", nameEs: "Galletas de arroz", aliases: ["rice cake", "rice cakes", "galleta de arroz", "galletas de arroz"], kcal: 70, protein: 1, carbs: 15, fat: 0, grams: 18 },
  { id: "honey", name: "Honey", nameEs: "Miel", aliases: ["honey", "miel"], kcal: 64, protein: 0, carbs: 17, fat: 0, grams: 21 },
  { id: "coffee", name: "Coffee", nameEs: "Café", aliases: ["coffee", "cafe", "café"], kcal: 5, protein: 0, carbs: 0, fat: 0, grams: 240 },
  // Colombian / LatAm staples. One standard serving each (home or "corrientazo" portion);
  // values are estimates from typical recipes and USDA/ICBF-style tables.
  { id: "arepa-blanca", name: "Arepa (plain)", nameEs: "Arepa blanca", aliases: ["arepa", "arepas", "arepa blanca", "arepa antioquena", "arepa antioqueña", "arepa de maiz", "arepa de maíz", "arepa sin queso"], kcal: 150, protein: 3, carbs: 31, fat: 2, grams: 80 },
  { id: "arepa-queso", name: "Arepa with cheese", nameEs: "Arepa de queso", aliases: ["arepa de queso", "arepa con queso", "arepa rellena de queso", "arepa con mantequilla y queso"], kcal: 280, protein: 10, carbs: 35, fat: 11, grams: 110 },
  { id: "arepa-choclo", name: "Corn arepa (choclo)", nameEs: "Arepa de choclo", aliases: ["arepa de choclo", "arepa de chocolo", "arepas de choclo"], kcal: 300, protein: 8, carbs: 40, fat: 12, grams: 120 },
  { id: "patacon", name: "Patacón", nameEs: "Patacón", aliases: ["patacon", "patacón", "patacones", "tostón", "toston", "tostones"], kcal: 140, protein: 1, carbs: 22, fat: 6, grams: 60 },
  { id: "bandeja-paisa", name: "Bandeja paisa", nameEs: "Bandeja paisa", aliases: ["bandeja paisa", "bandeja"], kcal: 1350, protein: 60, carbs: 120, fat: 70, grams: 850 },
  { id: "frijoles-antioquenos", name: "Frijoles antioqueños", nameEs: "Frijoles antioqueños", aliases: ["frijoles antioquenos", "frijoles antioqueños", "frijolada", "frijoles con garra", "frijoles con pezuña", "frijoles con pezuna"], kcal: 300, protein: 14, carbs: 40, fat: 9, grams: 250 },
  { id: "chicharron", name: "Chicharrón", nameEs: "Chicharrón", aliases: ["chicharron", "chicharrón", "chicharrones"], kcal: 330, protein: 18, carbs: 0, fat: 29, grams: 60 },
  { id: "chorizo", name: "Chorizo", nameEs: "Chorizo", aliases: ["chorizo", "chorizos", "chorizo antioqueno", "chorizo antioqueño"], kcal: 250, protein: 12, carbs: 2, fat: 22, grams: 80 },
  { id: "huevos-pericos", name: "Huevos pericos", nameEs: "Huevos pericos", aliases: ["huevos pericos", "huevo pericos", "huevos perico", "huevo perico", "pericos"], kcal: 210, protein: 13, carbs: 4, fat: 16, grams: 150 },
  { id: "bunuelo", name: "Buñuelo", nameEs: "Buñuelo", aliases: ["bunuelo", "buñuelo", "bunuelos", "buñuelos"], kcal: 170, protein: 5, carbs: 17, fat: 9, grams: 45 },
  { id: "pandebono", name: "Pandebono", nameEs: "Pandebono", aliases: ["pandebono", "pandebonos", "pan de bono", "pan de yuca", "pandeyuca"], kcal: 185, protein: 6, carbs: 20, fat: 9, grams: 50 },
  { id: "almojabana", name: "Almojábana", nameEs: "Almojábana", aliases: ["almojabana", "almojábana", "almojabanas", "almojábanas"], kcal: 170, protein: 6, carbs: 18, fat: 8, grams: 50 },
  { id: "empanada", name: "Empanada", nameEs: "Empanada", aliases: ["empanada", "empanadas", "empanada de carne", "empanada de pollo"], kcal: 200, protein: 6, carbs: 21, fat: 10, grams: 70 },
  { id: "ajiaco", name: "Ajiaco", nameEs: "Ajiaco", aliases: ["ajiaco", "ajiaco santafereno", "ajiaco santafereño", "ajiaco bogotano"], kcal: 400, protein: 28, carbs: 45, fat: 12, grams: 450 },
  { id: "sancocho", name: "Sancocho", nameEs: "Sancocho", aliases: ["sancocho", "sancocho de gallina", "sancocho de pollo", "sancocho de res", "sancocho trifasico", "sancocho trifásico"], kcal: 380, protein: 25, carbs: 45, fat: 11, grams: 450 },
  { id: "arroz-con-pollo", name: "Arroz con pollo", nameEs: "Arroz con pollo", aliases: ["arroz con pollo"], kcal: 500, protein: 28, carbs: 65, fat: 14, grams: 350 },
  { id: "calentado", name: "Calentado", nameEs: "Calentado", aliases: ["calentado", "calentado paisa"], kcal: 450, protein: 15, carbs: 60, fat: 17, grams: 300 },
  { id: "changua", name: "Changua", nameEs: "Changua", aliases: ["changua"], kcal: 230, protein: 13, carbs: 12, fat: 14, grams: 350 },
  { id: "tamal", name: "Tamal", nameEs: "Tamal", aliases: ["tamal", "tamales", "tamal tolimense"], kcal: 600, protein: 25, carbs: 60, fat: 29, grams: 400 },
  { id: "carne-asada", name: "Carne asada", nameEs: "Carne asada", aliases: ["carne asada", "res asada", "churrasco", "punta de anca", "sobrebarriga"], kcal: 300, protein: 40, carbs: 0, fat: 15, grams: 150 },
  { id: "pollo-asado", name: "Pollo asado (1/4)", nameEs: "Pollo asado (1/4)", aliases: ["pollo asado", "cuarto de pollo", "pollo a la brasa", "pollo broaster"], kcal: 360, protein: 40, carbs: 0, fat: 22, grams: 170 },
  { id: "platano-maduro", name: "Plátano maduro", nameEs: "Plátano maduro", aliases: ["platano maduro", "plátano maduro", "maduro", "maduros", "maduro frito", "tajadas", "tajadas de maduro"], kcal: 200, protein: 1, carbs: 32, fat: 8, grams: 100 },
  { id: "papa-criolla", name: "Papa criolla", nameEs: "Papa criolla", aliases: ["papa criolla", "papas criollas", "papitas criollas"], kcal: 120, protein: 3, carbs: 27, fat: 0, grams: 150 },
  { id: "yuca", name: "Yuca", nameEs: "Yuca", aliases: ["yuca", "yuca cocida", "cassava"], kcal: 190, protein: 2, carbs: 45, fat: 0, grams: 150 },
  { id: "aguapanela", name: "Aguapanela", nameEs: "Aguapanela", aliases: ["aguapanela", "agua de panela", "aguadepanela", "panela"], kcal: 95, protein: 0, carbs: 24, fat: 0, grams: 250 },
  { id: "tinto", name: "Tinto", nameEs: "Tinto", aliases: ["tinto", "tintico", "cafe tinto", "café tinto"], kcal: 20, protein: 0, carbs: 5, fat: 0, grams: 120 },
  { id: "chocolate-caliente", name: "Hot chocolate (milk)", nameEs: "Chocolate en leche", aliases: ["chocolate caliente", "chocolate en leche", "taza de chocolate", "chocolate con leche", "hot chocolate"], kcal: 200, protein: 8, carbs: 25, fat: 8, grams: 240 },
  { id: "mazamorra", name: "Mazamorra", nameEs: "Mazamorra", aliases: ["mazamorra", "mazamorra con leche", "mazamorra antioquena", "mazamorra antioqueña"], kcal: 220, protein: 6, carbs: 40, fat: 4, grams: 250 },
  { id: "avena-bebida", name: "Avena (drink)", nameEs: "Avena en leche", aliases: ["avena colombiana", "avena en leche", "vaso de avena", "avena fria", "avena fría", "avena bebida"], kcal: 210, protein: 7, carbs: 34, fat: 5, grams: 250 },
  { id: "jugo-lulo", name: "Lulo juice", nameEs: "Jugo de lulo", aliases: ["jugo de lulo", "lulo", "lulada", "lulo juice"], kcal: 110, protein: 1, carbs: 27, fat: 0, grams: 300 },
  { id: "jugo-mora", name: "Blackberry juice", nameEs: "Jugo de mora", aliases: ["jugo de mora", "mora", "moras", "blackberry juice"], kcal: 120, protein: 1, carbs: 30, fat: 0, grams: 300 },
  { id: "jugo-maracuya", name: "Passion fruit juice", nameEs: "Jugo de maracuyá", aliases: ["jugo de maracuya", "jugo de maracuyá", "maracuya", "maracuyá", "passion fruit juice"], kcal: 120, protein: 1, carbs: 30, fat: 0, grams: 300 },
  { id: "jugo-naranja", name: "Orange juice", nameEs: "Jugo de naranja", aliases: ["jugo de naranja", "orange juice", "zumo de naranja"], kcal: 110, protein: 2, carbs: 26, fat: 0, grams: 250 },
  { id: "gaseosa", name: "Soda", nameEs: "Gaseosa", aliases: ["gaseosa", "coca cola", "coca-cola", "cola", "refresco"], kcal: 150, protein: 0, carbs: 39, fat: 0, grams: 355 },
  { id: "gaseosa-zero", name: "Zero-sugar soda", nameEs: "Gaseosa sin azúcar", aliases: ["gaseosa zero", "gaseosa light", "coca cola zero", "coca-cola zero", "coca cola light", "coke zero"], kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 355 },
  { id: "vino", name: "Wine", nameEs: "Vino", aliases: ["vino", "vino tinto", "vino blanco", "copa de vino", "wine", "red wine"], kcal: 125, protein: 0, carbs: 4, fat: 0, grams: 150 },
  { id: "cerveza", name: "Beer", nameEs: "Cerveza", aliases: ["cerveza", "cervezas", "beer", "pola", "polas"], kcal: 150, protein: 1, carbs: 13, fat: 0, grams: 330 },
  {
    id: "water",
    name: "Water",
    nameEs: "Agua",
    aliases: ["water", "agua", "sparkling water", "agua con gas"],
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    grams: 240,
  },
];

type AliasEntry = { food: CatalogFood; alias: string; pattern: RegExp };

/** Every alias, longest first, so "arepa de queso" beats "queso" and "aguapanela" beats "agua". */
const ALIASES: AliasEntry[] = FOOD_CATALOG.flatMap((food) =>
  food.aliases.map((raw) => {
    const alias = foldFoodText(raw);
    return {
      food,
      alias,
      pattern: new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(alias)}(?:$|[^\\p{L}\\p{N}])`, "u"),
    };
  }),
).sort((a, b) => b.alias.length - a.alias.length);

/**
 * Longest whole-word alias wins ("pan" no longer matches inside "pandebono").
 * Falls back to the longest substring hit so plurals like "chickens" still resolve.
 */
export function matchFood(query: string): CatalogFood | null {
  const text = foldFoodText(query);
  if (!text) return null;
  const word = ALIASES.find((entry) => entry.pattern.test(text));
  if (word) return word.food;
  const partial = ALIASES.find((entry) => text.includes(entry.alias));
  return partial?.food ?? null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Lowercase, trimmed, accent-free form used for alias and name lookups. */
export function foldFoodText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}
