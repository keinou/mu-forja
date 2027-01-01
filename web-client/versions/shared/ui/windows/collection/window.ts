import { defineWindow } from '@/controllers/interface/windows';
import { CollectionWindow } from '.';

export default defineWindow({
  id: 'collection',
  slot: 'hud',
  order: 431,
  component: CollectionWindow,
});
