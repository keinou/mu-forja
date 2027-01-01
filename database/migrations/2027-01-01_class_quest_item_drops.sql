-- MU FORJA - migração de dados (drops dos itens de evolução de classe), 01/01/2027
-- Banco: PostgreSQL 16 (container openmu-db, database openmu).
--
-- Segunda classe e quests do Marlon: 0,1% -> 0,8% (média de 1.000 -> 125 abates).
-- Continua caindo somente com a quest ativa.
-- Terceira classe (3%, 4% e 5%) permanece como está, pois já cai mais rápido.

DO $$
DECLARE changed integer;
BEGIN
  UPDATE config."DropItemGroup" d
  SET "Chance" = 0.008
  WHERE d."Chance" = 0.001
    AND d."Id" IN (
      SELECT r."DropItemGroupId"
      FROM config."QuestItemRequirement" r
      JOIN config."QuestDefinition" q ON q."Id" = r."QuestDefinitionId"
      WHERE q."Group" = 0 AND q."Number" BETWEEN 0 AND 3
    );
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed NOT IN (0, 13) THEN
    RAISE EXCEPTION 'Unexpected number of changed quest drop groups: %', changed;
  END IF;
END $$;
