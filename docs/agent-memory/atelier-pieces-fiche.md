---
id: atelier-pieces-fiche
scope: decision
paths: ['src/components/repair/*part*', 'src/components/repair/repair-page.tsx', 'src/lib/types.ts', 'src/lib/api.ts']
tags: [atelier, pieces, prix]
last_reviewed: 2026-12-08
review_after_days: 90
confidence: verified
---

# Pièces de la fiche Atelier

Depuis « Informations techniques », le sélecteur ajoute des pièces du
catalogue et « Pièce unique » ouvre la saisie d'un nom, d'un prix unitaire et
d'une quantité. La case « Ajouter au catalogue » est facultative.
Les pièces uniques se corrigent depuis leur ligne. La quantité et la
suppression sont disponibles aussi hors édition sur une fiche active.

L'écran et le PDF font leurs totaux avec `@forestar-be/core/atelier`, sur les
prix portés par les lignes. Les changements de prix au catalogue ne modifient
pas les lignes déjà enregistrées. Le retour du PATCH fournit les identifiants
des lignes créées et le nouveau lien au catalogue. Le front actualise la
configuration après un ajout au catalogue.
