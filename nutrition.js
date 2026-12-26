/* Meal plan and targets from recomp_macros.xlsx.
   days: n = non-veg, d = drumstick (non-veg alternative), v = veg. Foods with no days are only in the "Add food" list.
   Macros are grams of protein, carbs, fat and fiber. Calories are protein x4, carbs x4, fat x9, as in the sheet. */
(function () {
  const list = [];
  const add = (id, meal, days, name, qty, p, c, f, b) => list.push({ id, meal, days: days.split('').filter(Boolean), name, qty, p, c, f, b, k: null });

  add('whey', 'breakfast', 'ndv', 'Transparent Labs whey', '1 scoop (31 g)', 28, 2, 1.5, 0);
  add('milk', 'breakfast', 'ndv', 'Whole milk', '100 ml', 3, 5, 3.5, 0);
  add('oats', 'breakfast', 'ndv', 'Oats', '55 g dry', 7, 37, 3.5, 5.5);
  add('cocoa', 'breakfast', 'ndv', 'Cocoa powder', '1 tsp', 1, 3, 1, 2);
  add('syrup', 'breakfast', 'ndv', 'Maple syrup or agave', '10 g', 0, 7, 0, 0);
  add('berries', 'breakfast', 'ndv', 'Mixed berries', '100 g', 1, 10, 0.3, 3);
  add('yogurt', 'breakfast', 'ndv', 'Greek yogurt, 2% plain', '170 g', 17, 7, 4, 0);
  add('walnuts', 'breakfast', 'ndv', 'Walnuts', '15 g (about 3)', 2, 2, 10, 1);

  add('rice-lunch', 'lunch', 'nv', 'Rice', '250 g cooked', 7, 70, 0, 2);
  add('sambar', 'lunch', 'nv', 'Sambar', '200 g', 12, 24, 4, 8);
  add('chicken-curry', 'lunch', 'n', 'Chicken curry', '150 g cooked chicken', 38, 5, 15, 0);
  add('poriyal', 'lunch', 'n', 'Poriyal', '100 g', 2, 8, 5, 3);
  add('paneer-curry', 'lunch', 'v', 'Paneer curry', '100 g', 18, 4, 14, 0);
  add('soya-lunch', 'lunch', 'v', 'Soya chunks curry', '100 g cooked', 17, 7, 3, 4);
  add('curd', 'lunch', 'nv', 'Curd', '100 g', 4, 4, 4, 0);
  add('basmati-lunch', 'lunch', 'd', 'Basmati rice', '300 g cooked (103 g dry)', 8, 84, 0, 2);
  add('drumsticks-lunch', 'lunch', 'd', 'Chicken drumsticks, skin removed', '2–3, about 155 g meat', 37, 0, 8, 0);
  add('veg-lunch', 'lunch', 'd', 'Steamed mixed veggies', '250 g', 8, 30, 1, 10);
  add('oil-lunch', 'lunch', 'd', 'Cooking oil', '2 tsp', 0, 0, 9, 0);

  add('brown-rice', 'dinner', 'nv', 'Brown rice or 3 rotis', '180 g or 3 rotis', 8, 60, 3, 5);
  add('dal', 'dinner', 'nv', 'Dal (toor or moong)', '200 g', 14, 20, 3, 6);
  add('fish-egg', 'dinner', 'n', 'Fish or egg curry', '120 g fish or 2 eggs', 26, 3, 14, 0);
  add('tofu-curry', 'dinner', 'v', 'Tofu curry', '150 g firm tofu', 18, 5, 9, 3);
  add('soya-dinner', 'dinner', 'v', 'Soya chunks curry', '50 g cooked', 8, 4, 2, 2);
  add('greens', 'dinner', 'nv', 'Sauteed greens', '100 g', 3, 6, 2, 4);
  add('basmati-dinner', 'dinner', 'd', 'Basmati rice', '250 g cooked (86 g dry)', 7, 70, 0, 2);
  add('drumstick-dinner', 'dinner', 'd', 'Chicken drumstick, skin removed', '1, about 60 g meat', 15, 0, 4, 0);
  add('eggs-dinner', 'dinner', 'd', 'Whole eggs', '2 eggs', 13, 1, 10, 0);
  add('veg-dinner', 'dinner', 'd', 'Steamed mixed veggies', '200 g', 7, 24, 1, 8);
  add('oil-dinner', 'dinner', 'd', 'Cooking oil', '1 tsp', 0, 0, 4.5, 0);

  add('pumpkin', 'snack', 'ndv', 'Pumpkin seeds', '10 g', 3, 1, 5, 0.6);
  add('almonds', 'snack', 'ndv', 'Almonds', '10 g (about 8)', 2, 2, 5, 1.2);
  add('guava', 'snack', 'ndv', 'Guava', '1 medium', 3, 15, 0, 5);
  add('banana', 'snack', 'nd', 'Banana', '1 medium', 1, 27, 0, 3);
  add('david-bar', 'snack', 'v', 'David Gold Protein Bar', '1 bar (65 g), optional', 28, 12, 2.5, 1);

  add('sunflower', 'snack', '', 'Sunflower seeds', '10 g', 2.1, 2, 5.1, 0.9);
  add('cashews', 'snack', '', 'Cashews', '10 g', 1.8, 3, 4.4, 0.3);

  window.DEFAULT_FOODS = list;
  window.DEFAULT_TARGETS = { k: 2750, p: 160, c: 360, f: 75, b: 38 };
  window.DEFAULT_VEG_DAYS = [1, 4, 6]; // Monday, Thursday, Saturday
})();
