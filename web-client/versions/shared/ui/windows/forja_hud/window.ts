import { defineWindow } from '@/controllers/interface/windows';
import { ForjaHud } from '.';

export default defineWindow({
  id: 'forja_hud',
  slot: 'hud',
  order: 420,
  component: ForjaHud,
});
