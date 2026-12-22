import { createContext, useContext } from 'react';
import { removeFood, saveFood, type FoodEntry } from '../../lib/trackStore';

// Where the food forms save to: your own log (the synced store), or a friend's (FriendDay provides that one).
export interface FoodLog { save: (e: Omit<FoodEntry, 'updatedAt'>) => void; remove: (id: string) => void; friend?: string }
export const FoodLogContext = createContext<FoodLog>({ save: saveFood, remove: removeFood });
export const useFoodLog = () => useContext(FoodLogContext);
