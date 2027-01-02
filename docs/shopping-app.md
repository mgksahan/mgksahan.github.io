# Shopping list

`/app/shopping` (`ShoppingPage.tsx`), section `shopping`. One list that is reused, instead of an epic per trip. Made for a phone in a shop: big rows, sorted by aisle, works offline.

## How it works

- **Add**: type or paste. Commas and line breaks separate products; amounts are read from either side ("2 avocados", "milk 2L"). The aisle is guessed from the name and can be changed (the dots on a row).
- **Shop**: tap a row, it moves to "In the cart". **Done shopping** records the cart as bought today; what was not ticked stays. Undo is in the message.
- **Again**: a product stays after it is bought. Bought twice or more, it shows under "Probably due again" once 80% of its usual gap has passed.
- **Stores** are optional. A product without one shows under every store.
- **Recipes** (Food): pick which ingredients to buy. Staples such as oil and salt start unticked. Two recipes that need the same product keep both amounts.
- **Trip** (Organizer): one task, id `shop_…`, so it is on the Board and calendar. Planning again moves it; Done shopping ticks it.
- **Claude** (MCP): `show_shopping_list`, `add_to_shopping_list`, `update_shopping_item`, `finish_shopping`, `plan_shopping_trip`.

## Data

Kind `shop` in the tracker store, one item per product: `{name, aisle, qty?, store?, note?, from? (recipe), need, got?, bought? (last 12 dates), addedAt}`.
`need` = on the list, `got` = in the cart. The backend must know the kind before the site ships (an unknown kind stalls the sync queue).

| File | Job |
|---|---|
| `src/app/lib/shopping.mjs` | The rules, pure. Byte-identical copy in my-aws-environment (`terraform/mcp/src/shopping.mjs`), where the tests are: change both together. |
| `src/app/lib/shoppingList.ts` | Applies them to the store, with undo. |
| `src/app/components/shopkit.tsx` | The parts other apps show: hub strip, trip link, Food header button, recipe sheet. |

Messages appear at the top (`say`): at the bottom they would cover "Done shopping".
