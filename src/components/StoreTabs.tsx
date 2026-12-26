import React, { useEffect } from 'react';
import { Heart, Home, LayoutGrid, ShoppingBag, User } from 'lucide-react';
import { useOff } from '../services/functionSwitches';

// Phones: the store's five main places at the bottom edge, under the thumb, like in an app. Each one does exactly what
// its button at the top or in the menu does. Not shown during the checkout, where only the next step counts.
// While it is there, <html> has the class has-tabs: the room it takes is then known to the rest of the page as --tabs
// (src/index.css), so notices stand above it.

export type StoreTab = 'HOME' | 'SHOP' | 'BAG' | 'WISHLIST' | 'ACCOUNT';

const TABS: Array<{ id: StoreTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'HOME', label: 'Home', icon: Home },
  { id: 'SHOP', label: 'Shop', icon: LayoutGrid },
  { id: 'BAG', label: 'Bag', icon: ShoppingBag },
  { id: 'WISHLIST', label: 'Wishlist', icon: Heart },
  { id: 'ACCOUNT', label: 'Account', icon: User },
];

export const StoreTabs: React.FC<{
  active: StoreTab | null;
  bag: number;
  saved: number;
  onGo: (tab: StoreTab) => void;
  covered: boolean; // the bag lies over the bar: it takes no room then
}> = ({ active, bag, saved, onGo, covered }) => {
  const noWishlist = useOff('store.wishlist'); // Admin → Control
  useEffect(() => {
    if (covered) return;
    document.documentElement.classList.add('has-tabs');
    return () => document.documentElement.classList.remove('has-tabs');
  }, [covered]);
  return (
  <nav
    aria-label="Main places"
    className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-14px_rgb(10_58_36/0.45)]"
  >
    <div className={`grid ${noWishlist ? 'grid-cols-4' : 'grid-cols-5'} h-14`}>
      {TABS.filter((t) => !(noWishlist && t.id === 'WISHLIST')).map(({ id, label, icon: Icon }) => {
        const on = active === id;
        const count = id === 'BAG' ? bag : id === 'WISHLIST' ? saved : 0;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onGo(id)}
            aria-current={on ? 'page' : undefined}
            aria-label={count > 0 ? `${label}, ${count}` : label}
            className="relative flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          >
            <span className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors ${on ? 'bg-brand-tint text-brand-2' : 'text-mute'}`}>
              <Icon className="w-5 h-5" />
            </span>
            <span className={`text-3xs leading-none font-semibold ${on ? 'text-brand-2' : 'text-mute'}`}>{label}</span>
            {count > 0 && (
              <span
                aria-hidden="true"
                className={`absolute top-1 left-1/2 ml-1.5 min-w-[17px] h-[17px] px-1 rounded-full text-3xs leading-none font-bold tabular-nums flex items-center justify-center ring-2 ring-white ${
                  id === 'BAG' ? 'bg-brand text-white' : 'bg-gold text-ink'
                }`}
              >
                {count > 99 ? '99+' : count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  </nav>
  );
};
