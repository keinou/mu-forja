-- MU FORJA - migração de dados (spawns bloqueados da Arena), 31/12/2026
-- Banco: PostgreSQL 16 (container openmu-db, database openmu).
--
-- Problema: dois spawn gates da Arena (mapa 6) eram tiles únicos bloqueados (atributo 4):
--   01a2afd9-3554-7694-8f13-5444aed7d694  (107,114)-(107,114)
--   01a2afd9-3554-7923-9b5f-04c42851b05d  (107,115)-(107,115)
-- O jogador colocado ali não conseguia andar (WalkSpeedCheck recusava os passos).
--
-- Correção: os dois gates passam a usar a mesma área do spawn/warp normal da Arena
--   01a2afd9-3554-7d95-bec7-6e94bd5bcd71  (101,115)-(103,117)
-- Obs.: GetRandomPoint trata X2/Y2 como exclusivos quando diferem de X1/Y1, então os
-- pontos de chegada são (101..102, 115..116). Todos caminháveis (atributo 0) e ligados
-- por BFS ao maior componente caminhável da Arena. O tile x=103 dessa área é bloqueado,
-- mas nunca é sorteado por causa do limite exclusivo. Nenhum terreno foi alterado.
--
-- Backup das linhas originais: D:\dev\backups\whi57\exitgates-before.csv
-- e dump do schema config em D:\dev\backups\whi57\config-before-whi57.sql
-- O OpenMU lê os gates na inicialização; é preciso reiniciar o servidor.

UPDATE config."ExitGate"
   SET "X1" = 101, "Y1" = 115, "X2" = 103, "Y2" = 117
 WHERE "Id" IN ('01a2afd9-3554-7694-8f13-5444aed7d694', '01a2afd9-3554-7923-9b5f-04c42851b05d')
   AND "MapId" = '00000300-0006-0000-0000-000000000000';

-- Reversão:
-- UPDATE config."ExitGate" SET "X1" = 107, "Y1" = 114, "X2" = 107, "Y2" = 114 WHERE "Id" = '01a2afd9-3554-7694-8f13-5444aed7d694';
-- UPDATE config."ExitGate" SET "X1" = 107, "Y1" = 115, "X2" = 107, "Y2" = 115 WHERE "Id" = '01a2afd9-3554-7923-9b5f-04c42851b05d';
