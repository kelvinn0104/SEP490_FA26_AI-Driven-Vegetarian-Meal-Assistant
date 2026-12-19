-- One atomic, repeatable upgrade. MealPlanItem and MealLog use intake factors, not recipe yield.
DO $single$
DECLARE
    before_row record;
    directions text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM veggieai."Recipe" WHERE "Servings" > 1) THEN RETURN; END IF;
    LOCK TABLE veggieai."Recipe", veggieai."RecipeIngredient" IN SHARE ROW EXCLUSIVE MODE;
    CREATE TABLE IF NOT EXISTS veggieai."RecipeYieldBackup20261219" (
        "RecipeId" integer PRIMARY KEY, "Original" jsonb NOT NULL, "Grams" jsonb NOT NULL
    );
    FOR before_row IN SELECT * FROM veggieai."Recipe" WHERE "Servings" > 1 LOOP
        INSERT INTO veggieai."RecipeYieldBackup20261219"
        SELECT before_row."Id", to_jsonb(before_row),
               coalesce(jsonb_object_agg("IngredientId", "QuantityG"), jsonb_build_object())
        FROM veggieai."RecipeIngredient" WHERE "RecipeId" = before_row."Id"
        ON CONFLICT ("RecipeId") DO NOTHING;

        UPDATE veggieai."RecipeIngredient"
        SET "QuantityG" = greatest(0.01, round("QuantityG" / before_row."Servings", 2))
        WHERE "RecipeId" = before_row."Id";

        -- Serving vessels, not temperatures, cooking times or ingredient counts.
        directions := regexp_replace(before_row."Instructions",
            '(ra |vào |đặt |bị )(' || before_row."Servings" || CASE WHEN before_row."Servings" = 2 THEN '|hai' ELSE '' END ||
            ') (tô|bát|chén|ly|đĩa|cốc|hũ)\M', '\1một \3', 'g');
        directions := regexp_replace(directions, '([Cc])hia (đều )?(ra |vào )?một ', '\1ho vào ', 'g');
        directions := regexp_replace(directions, '([Cc])hia (đều )?(ra )?' || before_row."Servings" || ' phần\M', '\1ho ra đĩa', 'g');
        directions := regexp_replace(directions, 'cắt (thành )?' || before_row."Servings" || ' (phần|miếng)\M', 'cắt miếng vừa ăn', 'g');
        directions := replace(directions, 'dọn ra 2 phần', 'dọn ra đĩa');
        directions := regexp_replace(directions, '([Cc])hia (bún|quinoa|cháo|cơm|chè|xôi|cuộn và nước canh) ra một ', '\1ho \2 vào ', 'g');
        IF before_row."Servings" = 2 THEN
            directions := replace(directions, 'một nửa (khoảng 90 g)', 'một nửa');
            directions := replace(directions, 'Múc bột thành 6 phần nhỏ', 'Múc bột thành 3 phần nhỏ');
            directions := replace(directions, 'Chia bột thành 4 phần bằng nhau', 'Chia bột thành 2 phần bằng nhau');
        ELSIF before_row."Servings" = 3 THEN
            directions := replace(directions, 'Chia thành 6 phần, vo tròn', 'Chia thành 2 phần, vo tròn');
            directions := replace(directions, 'Chia thành 3 miếng, nặn dẹt', 'Nặn thành một miếng dẹt');
            directions := replace(directions, 'khoảng 80 ml nước lạnh', 'khoảng 27 ml nước lạnh');
            directions := replace(directions, 'khoảng 150 ml nước nóng', 'khoảng 50 ml nước nóng');
            directions := replace(directions, 'khoảng 200 ml nước', 'khoảng 67 ml nước');
            directions := replace(directions, 'khoảng 50 ml nước lạnh', 'khoảng 17 ml nước lạnh');
        ELSIF before_row."Servings" = 4 THEN
            directions := replace(directions, 'Chia thành 12 viên bằng nhau', 'Chia thành 3 viên bằng nhau');
        ELSIF before_row."Servings" = 6 THEN
            directions := replace(directions, 'Ngâm 120 g hạt điều', 'Ngâm 20 g hạt điều');
        END IF;
        UPDATE veggieai."Recipe" SET "Servings" = 1, "Instructions" = directions WHERE "Id" = before_row."Id";
        -- Nutrition is already per person. Restore exact values after ingredient trigger rounding.
        UPDATE veggieai."Recipe" SET
            "KcalPerServing" = before_row."KcalPerServing", "ProteinG" = before_row."ProteinG",
            "CarbG" = before_row."CarbG", "FatG" = before_row."FatG", "IronMg" = before_row."IronMg",
            "B12Mcg" = before_row."B12Mcg", "CalciumMg" = before_row."CalciumMg", "ZincMg" = before_row."ZincMg"
        WHERE "Id" = before_row."Id";
    END LOOP;
END
$single$;
