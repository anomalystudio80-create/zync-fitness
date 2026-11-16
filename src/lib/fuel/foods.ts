export type CatalogFood = {
  id: string;
  name: string;
  aliases: string[];
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  grams: number;
};

/** Default servings. Text logging matches aliases; unmatched words stay editable. */
export const FOOD_CATALOG: CatalogFood[] = [
  { id: "egg", name: "Egg", aliases: ["egg", "eggs", "huevo", "huevos"], kcal: 78, protein: 6, carbs: 1, fat: 5, grams: 50 },
  { id: "egg-whites", name: "Egg whites", aliases: ["egg white", "egg whites", "clara", "claras", "claras de huevo"], kcal: 52, protein: 11, carbs: 1, fat: 0, grams: 100 },
  { id: "greek-yogurt", name: "Greek yogurt", aliases: ["greek yogurt", "yogurt", "yogur", "yogur griego", "yogurt griego"], kcal: 100, protein: 17, carbs: 6, fat: 1, grams: 170 },
  { id: "cottage", name: "Cottage cheese", aliases: ["cottage cheese", "cottage", "requeson", "requesón"], kcal: 110, protein: 13, carbs: 5, fat: 5, grams: 120 },
  { id: "milk", name: "Milk", aliases: ["milk", "leche"], kcal: 122, protein: 8, carbs: 12, fat: 5, grams: 240 },
  { id: "whey", name: "Protein shake", aliases: ["protein shake", "whey", "shake", "proteina", "proteína", "batido de proteina", "batido de proteína"], kcal: 120, protein: 24, carbs: 3, fat: 2, grams: 30 },
  { id: "chicken", name: "Chicken breast", aliases: ["chicken breast", "chicken", "pollo", "pechuga", "pechuga de pollo"], kcal: 165, protein: 31, carbs: 0, fat: 4, grams: 100 },
  { id: "turkey", name: "Turkey", aliases: ["turkey", "pavo"], kcal: 135, protein: 30, carbs: 0, fat: 1, grams: 100 },
  { id: "beef", name: "Lean beef", aliases: ["beef", "steak", "res", "carne", "bistec", "bife"], kcal: 180, protein: 26, carbs: 0, fat: 8, grams: 100 },
  { id: "salmon", name: "Salmon", aliases: ["salmon", "salmón"], kcal: 208, protein: 20, carbs: 0, fat: 13, grams: 100 },
  { id: "tuna", name: "Tuna", aliases: ["tuna", "atun", "atún"], kcal: 110, protein: 25, carbs: 0, fat: 1, grams: 100 },
  { id: "shrimp", name: "Shrimp", aliases: ["shrimp", "prawns", "camaron", "camarón", "camarones"], kcal: 99, protein: 24, carbs: 0, fat: 1, grams: 100 },
  { id: "tofu", name: "Tofu", aliases: ["tofu"], kcal: 144, protein: 17, carbs: 3, fat: 9, grams: 150 },
  { id: "rice", name: "Rice", aliases: ["rice", "white rice", "arroz", "arroz blanco"], kcal: 205, protein: 4, carbs: 45, fat: 0, grams: 150 },
  { id: "brown-rice", name: "Brown rice", aliases: ["brown rice", "arroz integral"], kcal: 215, protein: 5, carbs: 45, fat: 2, grams: 150 },
  { id: "oats", name: "Oats", aliases: ["oats", "oatmeal", "avena"], kcal: 150, protein: 5, carbs: 27, fat: 3, grams: 40 },
  { id: "bread", name: "Toast", aliases: ["toast", "bread", "pan", "tostada", "tostadas"], kcal: 80, protein: 3, carbs: 14, fat: 1, grams: 30 },
  { id: "pasta", name: "Pasta", aliases: ["pasta", "fideos", "espagueti", "spaghetti"], kcal: 220, protein: 8, carbs: 43, fat: 1, grams: 150 },
  { id: "potato", name: "Potato", aliases: ["potato", "potatoes", "papa", "papas", "patata", "patatas"], kcal: 160, protein: 4, carbs: 37, fat: 0, grams: 180 },
  { id: "sweet-potato", name: "Sweet potato", aliases: ["sweet potato", "camote", "boniato", "batata"], kcal: 112, protein: 2, carbs: 26, fat: 0, grams: 130 },
  { id: "banana", name: "Banana", aliases: ["banana", "bananas", "platano", "plátano", "platanos", "plátanos"], kcal: 105, protein: 1, carbs: 27, fat: 0, grams: 118 },
  { id: "apple", name: "Apple", aliases: ["apple", "manzana"], kcal: 95, protein: 0, carbs: 25, fat: 0, grams: 180 },
  { id: "berries", name: "Berries", aliases: ["berries", "blueberries", "strawberries", "fresas", "frutos rojos", "arandanos", "arándanos"], kcal: 50, protein: 1, carbs: 12, fat: 0, grams: 80 },
  { id: "orange", name: "Orange", aliases: ["orange", "naranja"], kcal: 62, protein: 1, carbs: 15, fat: 0, grams: 130 },
  { id: "broccoli", name: "Broccoli", aliases: ["broccoli", "brocoli", "brócoli"], kcal: 55, protein: 4, carbs: 11, fat: 1, grams: 150 },
  { id: "spinach", name: "Spinach", aliases: ["spinach", "espinaca", "espinacas"], kcal: 20, protein: 2, carbs: 3, fat: 0, grams: 80 },
  { id: "salad", name: "Salad", aliases: ["salad", "greens", "ensalada", "verduras"], kcal: 40, protein: 2, carbs: 6, fat: 1, grams: 100 },
  { id: "avocado", name: "Avocado", aliases: ["avocado", "aguacate", "palta"], kcal: 160, protein: 2, carbs: 9, fat: 15, grams: 100 },
  { id: "olive-oil", name: "Olive oil", aliases: ["olive oil", "oil", "aceite", "aceite de oliva"], kcal: 120, protein: 0, carbs: 0, fat: 14, grams: 14 },
  { id: "almonds", name: "Almonds", aliases: ["almonds", "almond", "almendra", "almendras"], kcal: 170, protein: 6, carbs: 6, fat: 15, grams: 28 },
  { id: "peanut-butter", name: "Peanut butter", aliases: ["peanut butter", "pb", "crema de cacahuate", "mantequilla de mani", "mantequilla de maní"], kcal: 190, protein: 7, carbs: 7, fat: 16, grams: 32 },
  { id: "cheese", name: "Cheese", aliases: ["cheese", "queso"], kcal: 110, protein: 7, carbs: 1, fat: 9, grams: 28 },
  { id: "beans", name: "Beans", aliases: ["beans", "black beans", "frijoles", "frijol", "porotos"], kcal: 130, protein: 8, carbs: 23, fat: 1, grams: 120 },
  { id: "lentils", name: "Lentils", aliases: ["lentils", "lentejas"], kcal: 140, protein: 10, carbs: 24, fat: 1, grams: 120 },
  { id: "quinoa", name: "Quinoa", aliases: ["quinoa", "quinua"], kcal: 180, protein: 7, carbs: 32, fat: 3, grams: 150 },
  { id: "tortilla", name: "Tortilla", aliases: ["tortilla", "wrap"], kcal: 140, protein: 4, carbs: 24, fat: 4, grams: 50 },
  { id: "rice-cake", name: "Rice cakes", aliases: ["rice cake", "rice cakes", "galleta de arroz", "galletas de arroz"], kcal: 70, protein: 1, carbs: 15, fat: 0, grams: 18 },
  { id: "honey", name: "Honey", aliases: ["honey", "miel"], kcal: 64, protein: 0, carbs: 17, fat: 0, grams: 21 },
  { id: "coffee", name: "Coffee", aliases: ["coffee", "cafe", "café"], kcal: 5, protein: 0, carbs: 0, fat: 0, grams: 240 },
  {
    id: "water",
    name: "Water",
    aliases: ["water", "agua", "sparkling water", "agua con gas"],
    kcal: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    grams: 240,
  },
];

const RANKED = [...FOOD_CATALOG].sort(
  (a, b) => longestAlias(b) - longestAlias(a),
);

export function matchFood(query: string): CatalogFood | null {
  const text = fold(query);
  if (!text) return null;
  for (const food of RANKED) {
    if (food.aliases.some((alias) => text.includes(fold(alias)))) return food;
  }
  return null;
}

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

function longestAlias(food: CatalogFood): number {
  return food.aliases.reduce((max, alias) => Math.max(max, alias.length), 0);
}
