import customBlocks from '@hermes/blocks';
import { tasks } from './shared';

export function getBlocks() {
  return { ...tasks, ...customBlocks() };
}
