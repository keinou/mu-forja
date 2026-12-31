import { defineWindow } from '@/controllers/interface/windows';
import { PassiveTreeWindow } from '.';

export default defineWindow({
  id: 'passive_tree',
  slot: 'hud',
  order: 430,
  component: PassiveTreeWindow,
});
