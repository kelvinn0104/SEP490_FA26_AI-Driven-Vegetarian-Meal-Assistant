const allergyNames = {
  peanut: "Đậu phộng (lạc)",
  soy: "Đậu nành",
  "tree nuts": "Các loại hạt cây",
  sesame: "Mè (vừng)",
  mushroom: "Nấm",
  gluten: "Gluten (lúa mì và một số ngũ cốc)",
};

export function allergyLabel(allergy) {
  return (
    allergy.nameVi ||
    allergyNames[allergy.name?.trim().toLowerCase()] ||
    allergy.name
  );
}
