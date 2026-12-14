---
name: Regra do P na Fonte Pax (encaixe)
description: O P aproxima a letra seguinte quando a borda esquerda dela recua no alto (somente A e J, com limite máximo de aproximação); vale para o gerador e para as artes de logotipo.
---
Regra única no motor do gerador (font-packs-render.ts, função avancoComEncaixe): depois de P (fonte Pax), a próxima letra encosta o máximo que a folga normal permite, calculado linha a linha na escala real. Nunca afasta nem sobrepõe; letras de borda reta (E, D, L...) ficam como estavam.
**Why:** Dr. Caio notou o P "distante" do A; pediu a regra no gerador e nas artes de logotipo.
**How to apply:** logotipos por categoria são PNGs gerados pelo gerador: ao mudar a regra, gerar a arte de novo (paxodonto-headline*.png).
