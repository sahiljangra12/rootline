/* Rootline crop profiles.
 * Tree-fruit critical temperatures (°F, 30-minute exposure) are from the
 * MSU Extension compilation of WSU/MSU bulletins (apple WSU EB0913, pear WSU EB0978,
 * peach WSU EB0914, cherries WSU EB1128 / MSU Rpt. 220).
 * stage = [GDD at which the stage begins, name, 10% kill °F, 90% kill °F]
 * GDD = growing degree-days base 42 °F summed from March 1 (the MSU Enviroweather convention).
 * Stage GDD values are approximations read from MSU NW Michigan Horticulture Research Center
 * growth-stage records and pest-guide charts; growers can calibrate with their own bloom date.
 * Field-crop windows and heat thresholds are simplified agronomic rules of thumb.
 */
(function (root) {
  const CROPS = {
    apple: {
      name: "Apples", noun: "apple", group: "fruit", bloomGDD: 330, endGDD: 500,
      stages: [[90, "Silver tip", 15, 2], [120, "Green tip", 18, 10], [170, "Half-inch green", 23, 15], [220, "Tight cluster", 27, 21],
               [270, "First pink", 28, 24], [300, "Full pink", 28, 25], [330, "Full bloom", 28, 25], [420, "Petal fall", 28, 25]],
      heat: { f: 95, months: [7, 8] }, dry: { months: [5, 9] }, wet: { months: [4, 6] }
    },
    pear: {
      name: "Pears", noun: "pear", group: "fruit", bloomGDD: 300, endGDD: 460,
      stages: [[80, "Bud swell", 15, 0], [110, "Bud burst", 20, 6], [170, "Tight cluster", 24, 15], [210, "First white", 25, 19],
               [240, "Full white", 26, 22], [270, "First bloom", 27, 23], [300, "Full bloom", 28, 24], [380, "Post bloom", 28, 24]],
      heat: { f: 95, months: [7, 8] }, dry: { months: [5, 9] }, wet: { months: [4, 6] }
    },
    peach: {
      name: "Peaches", noun: "peach", group: "fruit", bloomGDD: 210, endGDD: 370,
      stages: [[60, "Bud swell", 18, 1], [90, "Calyx green", 21, 5], [120, "Calyx red", 23, 9], [150, "First pink", 25, 15],
               [180, "First bloom", 26, 21], [210, "Full bloom", 27, 24], [290, "Post bloom", 28, 25]],
      heat: { f: 100, months: [6, 8] }, dry: { months: [5, 8] }, wet: { months: [4, 6] }
    },
    sweetcherry: {
      name: "Sweet cherries", noun: "sweet cherry", group: "fruit", bloomGDD: 250, endGDD: 420,
      stages: [[55, "Bud swell", 15, 0], [90, "Side green", 24, 10], [115, "Green tip", 26, 22], [145, "Tight cluster", 26, 24],
               [175, "Open cluster", 28, 24], [205, "First white", 28, 24], [250, "Full bloom", 28, 24], [340, "Post bloom", 28, 24]],
      heat: { f: 95, months: [6, 7] }, dry: { months: [4, 7] }, wet: { months: [5, 7] }
    },
    tartcherry: {
      name: "Tart cherries", noun: "tart cherry", group: "fruit", bloomGDD: 260, endGDD: 430,
      stages: [[60, "Bud swell", 15, 0], [100, "Side green", 24, 10], [125, "Green tip", 26, 22], [155, "Tight cluster", 26, 24],
               [185, "Open cluster", 28, 24], [215, "First bloom", 28, 24], [260, "Full bloom", 28, 24], [350, "Post bloom", 28, 24]],
      heat: { f: 95, months: [6, 7] }, dry: { months: [4, 7] }, wet: { months: [5, 7] }
    },
    plum: {
      name: "European plums", noun: "plum", group: "fruit", bloomGDD: 285, endGDD: 440,
      stages: [[100, "Bud swell", 14, 0], [140, "Side white", 17, 3], [170, "Tip green", 20, 7], [200, "Tight cluster", 24, 16],
               [230, "First white", 26, 22], [260, "First bloom", 27, 23], [285, "Full bloom", 28, 23], [360, "Post bloom", 28, 23]],
      heat: { f: 95, months: [7, 8] }, dry: { months: [5, 9] }, wet: { months: [4, 6] }
    },
    corn: {
      name: "Corn", soilMin: 50, plantMonths: [4, 5], noun: "corn", group: "field", plantDOY: 120,
      heat: { f: 95, months: [7, 7] }, dry: { months: [6, 8] }, wet: { months: [4, 5] }
    },
    soybean: {
      name: "Soybeans", soilMin: 54, plantMonths: [5, 6], noun: "soybean", group: "field", plantDOY: 135,
      heat: { f: 95, months: [8, 8] }, dry: { months: [7, 8] }, wet: { months: [5, 6] }
    },
    wheat: {
      name: "Winter wheat", soilMin: 40, plantMonths: [9, 10], noun: "wheat", group: "field", plantDOY: 280,
      heat: { f: 90, months: [5, 6] }, dry: { months: [3, 5] }, wet: { months: [6, 7] }
    },
    cotton: {
      name: "Cotton", soilMin: 65, plantMonths: [4, 5], noun: "cotton", group: "field", plantDOY: 130,
      heat: { f: 100, months: [7, 8] }, dry: { months: [6, 8] }, wet: { months: [9, 10] }
    },
    tomato: {
      name: "Tomatoes & vegetables", soilMin: 60, plantMonths: [4, 6], noun: "vegetable", group: "field", plantDOY: 130,
      heat: { f: 90, months: [6, 8] }, dry: { months: [6, 8] }, wet: { months: [5, 8] }
    },
    potato: {
      name: "Potatoes", soilMin: 45, plantMonths: [3, 5], noun: "potato", group: "field", plantDOY: 120,
      heat: { f: 86, months: [7, 8] }, dry: { months: [6, 8] }, wet: { months: [8, 9] }
    },
    pasture: {
      name: "Hay & pasture", soilMin: 45, plantMonths: [3, 5], noun: "hay and pasture", group: "field", plantDOY: 90,
      heat: { f: 95, months: [6, 8] }, dry: { months: [4, 8] }, wet: { months: [5, 6] }
    }
  };
  root.CROPS = CROPS;
  if (typeof module !== "undefined") module.exports = CROPS;
})(typeof window !== "undefined" ? window : globalThis);
