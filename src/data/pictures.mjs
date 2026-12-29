// A picture for the best known openings, from the story told beside it. Keyed by slug: [caption, drawing].
// Every caption has to be true and has to explain the picture. No opening gets one just to have one.
// Each is drawn on 320 x 240 with the ground at 240, in four flat colors: w paper, r red, s light red, i ink. n has no outline, l is only a line.

const R = (x, y, w, h, c = "w", rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${c}"/>`;
const P = (d, c = "w") => `<path d="${d}" class="${c}"/>`;
const C = (x, y, r, c = "w") => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`;
const L = (d, c = "l") => P(d, c);
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
/** A chess piece standing on the ground, or on `y`. */
const man = (kind, x, size = 72, ink = "black", y = 240) => `<svg x="${x}" y="${y - size * 0.92}" width="${size}" height="${size}" viewBox="0 0 140 140" class="in-${ink}"><use href="#${kind}"/></svg>`;
const arch = (x, y, w, h, c = "i") => P(`M${x} ${y}V${y - h + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y - h + w / 2}V${y}Z`, c);
const letter = (x, y) => R(x, y, 62, 42) + L(`M${x} ${y + 2}L${x + 31} ${y + 24}L${x + 62} ${y + 2}`) + C(x + 31, y + 25, 7, "r");
const flag = (x, y, c = "r") => L(`M${x} ${y}V${y - 34}`) + P(`M${x} ${y - 34}H${x + 30}V${y - 16}H${x}Z`, c);

/** The hands say 19:22. */
const london = R(22, 192, 110, 48, "s") + each(5, (i) => arch(32 + i * 20, 226, 10, 22)) + each(6, (i) => P(`M${22 + i * 21} 192l5 -16l5 16Z`, "i"))
  + R(134, 112, 56, 128) + L("M148 126V240M162 126V240M176 126V240M134 158H190M134 198H190")
  + R(126, 58, 72, 56, "r") + C(162, 86, 23) + L("M162 86L176 98M162 86L154 95") + C(162, 86, 2.5, "i")
  + R(134, 42, 56, 16) + each(4, (i) => arch(139 + i * 12.5, 58, 7, 12)) + P("M130 42L156 10H168L194 42Z", "i") + L("M162 10V0") + man("b", 222);

const paris = R(84, 82, 152, 158) + R(76, 56, 168, 26, "r") + R(68, 80, 184, 12) + each(9, (i) => R(84 + i * 17.6, 62, 9, 12, "w")) + arch(126, 240, 68, 112)
  + L("M84 124H126M194 124H236") + R(94, 150, 22, 60, "s") + R(204, 150, 22, 60, "s") + R(94, 102, 22, 14, "s") + R(204, 102, 22, 14, "s") + letter(6, 184) + man("p", 250, 66);

const edinburgh = P("M18 240L44 190L66 178L84 142H240L262 170L286 190L304 240Z", "i") + L("M70 214L96 184M150 220L170 176M226 214L214 180", "l light")
  + R(74, 104, 60, 52) + P("M74 104V92H84V100H94V92H104V100H114V92H124V100H134V104Z") + R(134, 82, 62, 74, "s") + P("M130 82L165 52L200 82Z", "r") + R(196, 112, 62, 44) + P("M196 112V100H206V108H216V100H226V108H236V100H246V108H258V112Z")
  + each(3, (i) => R(84 + i * 16, 122, 7, 14, "i")) + each(2, (i) => arch(146 + i * 24, 122, 12, 22)) + each(3, (i) => R(206 + i * 17, 126, 7, 12, "i")) + flag(165, 52) + L("M167 20L193 34M167 34L193 20", "l light");

const etna = P("M10 240L118 92Q132 84 144 92L156 88Q168 84 178 94L310 240Z", "s") + P("M118 92Q132 84 144 92L156 88Q168 84 178 94L190 107L172 122L160 108L148 146L134 112L118 128L106 108Z", "r")
  + C(150, 62, 16) + C(172, 50, 19) + C(200, 40, 16) + C(222, 26, 12) + man("n", 226, 74, "black", 232) + P("M0 240V222Q16 210 32 222T64 222T96 222T128 222T160 222T192 222T224 222T256 222T288 222T320 222V240Z", "i");

const rome = P("M34 240V100Q34 90 50 84Q104 64 168 72V108L206 114V148L286 162V240Z") + L("M34 120Q100 100 168 108M34 160Q120 140 206 148M34 200Q150 186 286 198")
  + each(5, (i) => arch(48 + i * 24, 116 - i * 2.5, 12, 22, "s")) + each(7, (i) => arch(46 + i * 23, 154 - i * 1.6, 13, 24, "i")) + each(10, (i) => arch(44 + i * 24, 195 + (i > 6 ? 1 : 0), 14, 26, "r")) + each(10, (i) => arch(44 + i * 24, 240, 15, 30, "i"));

const lopez = P("M84 64Q84 52 96 52H226V212H96Q84 212 84 224Z", "r") + P("M84 224Q84 212 96 212H226V236H96Q84 236 84 224Z") + L("M98 224H222M100 218H224M100 230H224", "l thin") + L("M104 52V212") + R(118, 70, 94, 124, "r")
  + `<text x="165" y="182" class="year">1561</text>` + P("M165 84V136M148 100H182", "l light") + R(220, 78, 16, 12, "i") + R(220, 172, 16, 12, "i") + man("b", 246, 74) + P("M20 240V218Q20 210 30 210V202H50V210Q60 210 60 218V240Z", "i") + P("M41 204Q36 140 70 84Q80 128 58 164Z") + L("M41 204Q48 150 70 84");

const vienna = R(30, 168, 150, 72) + P("M30 168L56 92H174L180 168Z", "s") + each(3, (i) => L(`M${51 - i * 6} ${118 + i * 20}${each(15 + i, (k) => `l8 ${k % 2 ? 11 : -11}`)}`, "l red")) + each(5, (i) => arch(44 + i * 27, 224, 14, 38)) + R(180, 128, 62, 112) + P("M184 128L211 0L238 128Z", "i") + L("M200 60H222M194 90H228", "l light")
  + P("M180 128L188 104L196 128ZM226 128L234 104L242 128Z", "r") + arch(200, 176, 22, 36, "r") + arch(198, 240, 26, 44) + man("n", 248, 72);

const samovar = P("M112 88Q96 100 98 136Q100 176 134 190H186Q220 176 222 136Q224 100 208 88Z", "r") + R(104, 78, 112, 12) + R(130, 62, 60, 16, "i") + P("M134 62Q124 34 146 28H174Q196 34 186 62Z") + P("M188 50Q204 50 204 36") + R(150, 18, 20, 10, "i") + C(160, 12, 6, "r")
  + P("M146 190H174V214H190Q200 214 200 226V240H120V226Q120 214 130 214H146Z", "i") + L("M98 112Q76 108 76 128Q76 146 98 146M222 112Q244 108 244 128Q244 146 222 146") + C(160, 128, 20) + R(152, 158, 16, 24, "i") + L("M112 112Q120 100 134 100", "l light")
  + P("M34 214H78V224Q78 238 66 238H46Q34 238 34 224Z") + L("M78 220H88V230H76M46 204Q40 196 46 188M62 204Q56 196 62 188") + man("p", 248, 64);

const berlin = R(40, 112, 240, 26) + R(56, 90, 208, 22, "r") + each(8, (i) => L(`M${76 + i * 24} 92V110`, "l light")) + each(6, (i) => R(52 + i * 40, 138, 18, 90) + L(`M${61 + i * 40} 144V222`, "l thin") + R(48 + i * 40, 134, 26, 8, "s")) + R(40, 228, 240, 12, "s") + R(120, 78, 80, 12, "i") + man("n", 125, 76, "black", 80);

const longship = L("M160 196V26") + P("M92 44Q160 28 228 44Q214 96 228 144Q160 128 92 144Q106 96 92 44Z") + P("M119 39Q132 88 119 138Q106 140 92 144Q106 96 92 44Q106 41 119 39ZM146 36.500Q158 86 146 135.500Q158 135 173 135.500Q186 86 173 36.500Q158 35 146 36.500ZM201 39Q214 40 228 44Q214 96 228 144Q214 140 201 138Q212 88 201 39Z", "r")
  + P("M34 176Q160 206 286 176Q276 240 218 240H102Q44 240 34 176Z", "i") + P("M36 182Q18 150 36 118Q30 104 14 106Q20 88 40 90Q62 94 58 118Q48 146 58 186Z", "i") + C(38, 102, 3, "w n") + P("M284 182Q302 152 288 128Q276 122 278 112Q300 110 304 128Q312 156 292 184Z", "i")
  + each(6, (i) => C(78 + i * 33, 196 + (i > 0 && i < 5 ? 5 : 0), 14, i % 2 ? "w" : "r") + C(78 + i * 33, 196 + (i > 0 && i < 5 ? 5 : 0), 3, "i")) + P("M0 240V230Q16 218 32 230T64 230T96 230T128 230T160 230T192 230T224 230T256 230T288 230T320 230V240Z", "s");

const television = L("M150 60L118 14M170 60L206 10") + C(118, 14, 4, "r") + C(206, 10, 4, "r") + L("M96 212L84 240M224 212L236 240") + R(60, 58, 200, 156, "r", 12) + R(78, 76, 124, 118, "i", 14) + R(84, 82, 112, 106, "w", 12) + man("q", 92, 96, "black", 180) + C(231, 96, 12) + L("M231 96V87") + C(231, 130, 12) + L("M231 130L238 136") + each(4, (i) => L(`M218 ${158 + i * 9}H244`, "l light"));

const radio = P("M82 240V122A78 78 0 0 1 238 122V240Z", "r") + P("M104 170V126A56 56 0 0 1 216 126V170Z") + each(5, (i) => L(`M${120 + i * 20} ${[92, 77, 72, 77, 92][i]}V170`)) + L("M104 132H216") + R(112, 184, 96, 22, "i") + L("M122 195H198M150 188V202", "l light") + C(122, 223, 9) + C(160, 223, 9) + C(198, 223, 9)
  + L("M58 96Q40 126 58 156M38 80Q12 126 38 172M262 96Q280 126 262 156M282 80Q308 126 282 172", "l red");

const elephant = R(128, 190, 24, 50, "s") + R(206, 190, 24, 50, "s") + P("M96 150Q94 108 140 108H214Q262 110 264 160V240H230V204Q200 216 176 208V240H142V202Q104 192 96 150Z") + P("M264 146Q280 160 274 188") + P("M118 108Q74 88 50 112Q32 130 34 170Q34 204 18 206Q8 206 10 196L-2 198Q0 224 22 224Q52 222 54 178Q92 190 116 166Z", "w") + P("M94 104Q134 96 138 132Q138 168 108 166Q88 150 94 104Z", "s") + C(66, 132, 3.5, "i") + P("M54 164Q58 184 40 190Q62 196 72 168Z", "w")
  + P("M142 104H226V150Q184 162 142 150Z", "r") + L("M142 138Q184 150 226 138", "l light") + R(150, 96, 68, 12, "i") + man("b", 152, 66, "white", 98) + L("M146 232H172M234 232H260", "l thin");

const onion = (x, y, w, c, h = w * 1.05) => P(`M${x - w * 0.34} ${y}Q${x - w * 0.72} ${y - h * 0.42} ${x - w * 0.2} ${y - h * 0.8}Q${x - 3} ${y - h * 0.95} ${x} ${y - h * 1.2}Q${x + 3} ${y - h * 0.95} ${x + w * 0.2} ${y - h * 0.8}Q${x + w * 0.72} ${y - h * 0.42} ${x + w * 0.34} ${y}Z`, c) + L(`M${x - w * 0.42} ${y - h * 0.22}Q${x} ${y - h * 0.5} ${x + w * 0.32} ${y - h * 0.68}M${x - w * 0.1} ${y - h * 0.06}Q${x + w * 0.24} ${y - h * 0.2} ${x + w * 0.45} ${y - h * 0.4}`, c === "w" ? "l red" : "l light");
const moscow = R(70, 150, 34, 90) + R(216, 150, 34, 90) + onion(87, 150, 44, "r") + onion(233, 150, 44, "i") + R(104, 134, 34, 106, "s") + R(182, 134, 34, 106, "s") + onion(121, 134, 40, "w") + onion(199, 134, 40, "r") + R(136, 122, 48, 118) + P("M136 122L154 50H166L184 122Z", "r") + L("M142 100H178M148 76H172", "l light") + onion(160, 50, 24, "i") + R(40, 196, 240, 44, "r") + each(7, (i) => arch(52 + i * 33, 240, 18, 30, i % 2 ? "i" : "w")) + L("M40 204H280", "l light") + each(3, (i) => arch([80, 153, 226][i], 184, 14, 26));

const spire = (x, top, w, c) => P(`M${x - w / 2} 240L${x - w / 2 + 3} ${top + 74}Q${x - w * 0.3} ${top + 26} ${x} ${top}Q${x + w * 0.3} ${top + 26} ${x + w / 2 - 3} ${top + 74}L${x + w / 2} 240Z`, c) + each(5, (i) => L(`M${x - 4} ${top + 48 + i * 18}H${x + 4}`, c === "w" ? "l" : "l light")) + C(x, top - 2, 6, "r");
const barcelona = spire(94, 58, 40, "s") + spire(226, 58, 40, "s") + spire(138, 24, 42, "w") + spire(182, 24, 42, "w") + P("M66 240V196L104 158L132 186L160 132L188 186L216 158L254 196V240Z", "r") + arch(92, 240, 28, 44) + arch(200, 240, 28, 44) + arch(140, 240, 40, 66) + C(160, 160, 8) + L("M270 240V78M258 88H316M270 78L306 88M304 88V122") + R(296, 122, 18, 14, "s");

const windmill = P("M118 240L132 112H188L202 240Z") + P("M126 112Q128 74 160 72Q192 74 194 112Z", "r") + R(104, 188, 112, 10, "i") + L("M112 198V212M208 198V212") + arch(148, 240, 26, 34, "i") + R(152, 138, 16, 18, "s") + each(4, (i) => `<g transform="rotate(${22 + i * 90} 160 96)">${L("M160 96V6")}${P("M163 12H186V78H163Z", "w")}${L("M163 34H186M163 56H186M174.500 12V78", "l thin")}</g>`) + C(160, 96, 7, "i")
  + each(4, (i) => { const x = [34, 62, 246, 278][i], t = [196, 208, 206, 194][i]; return L(`M${x} 240V${t}`) + P(`M${x - 9} ${t - 18}L${x - 4} ${t - 11}L${x} ${t - 20}L${x + 4} ${t - 11}L${x + 9} ${t - 18}V${t - 6}Q${x + 7} ${t + 3} ${x} ${t + 3}Q${x - 7} ${t + 3} ${x - 9} ${t - 6}Z`, "r"); });

const staunton = man("n", 76, 182, "white big") + `<g transform="translate(-4 14)">` + P("M108 82L118 30Q150 14 184 30L188 76Z", "i") + P("M112 64Q146 52 187 60L188 76L108 82Z", "r") + P("M88 86Q146 58 212 74Q214 84 206 86Q146 74 96 98Q86 98 88 86Z", "i") + "</g>" + C(150, 131, 15, "l") + L("M157 145Q172 174 166 200", "l thin") + L("M256 240V130Q256 112 272 112Q288 112 288 128") + C(256, 152, 4, "r");

export const pictures = {
  "london-system": ["Big Ben, for the London tournament of 1922.", london],
  "french-defense": ["The Arc de Triomphe was finished in 1836, the year the match by post ended.", paris],
  "scotch-game": ["Edinburgh Castle. The city took on London by post in 1824.", edinburgh],
  "sicilian-defense": ["Mount Etna, for Pietro Carrera's home in Sicily.", etna],
  "italian-game": ["The Colosseum, for the Italian players who worked on it around 1600.", rome],
  "ruy-lopez": ["Ruy López wrote about it in his chess book of 1561.", lopez],
  "vienna-game": ["St. Stephen's Cathedral, in Carl Hamppe's Vienna.", vienna],
  "petrovs-defense": ["A samovar, because it's called the Russian Game too.", samovar],
  "caro-kann-defense": ["The Brandenburg Gate. Horatio Caro lived in Berlin.", berlin],
  "scandinavian-defense": ["A longship, for the Scandinavian players who brought it back.", longship],
  "queens-gambit": ["On paper around 1500, on television in 2020.", television],
  "semi-slav-defense": ["The moves of Botvinnik's win over Denker in 1945 were sent by radio.", radio],
  "indian-defense": ["An elephant, for Moheschunder Bannerjee of Bengal. In old Indian chess it stood where the bishop does.", elephant],
  "kings-indian-defense": ["St. Basil's in Moscow, for the Soviet players who showed how much punch it has.", moscow],
  "catalan-opening": ["The Sagrada Família was still being built when Barcelona held its tournament in 1929.", barcelona],
  "dutch-defense": ["A windmill, for Elias Stein of The Hague.", windmill],
  "english-opening": ["A gentleman, for Howard Staunton, who played it in 1843.", staunton],
};
