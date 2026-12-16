import * as fs from 'fs';
import * as path from 'path';
import { parseFoodHallMenu } from '../../src/scrapers/foodhall';
import { MenuItem } from '../../src/types/menu';

const orderMenu = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../fixtures/foodhall-order.json'), 'utf8')
) as unknown;

describe('Food Hall parser', () => {
    test('uses order prices for weekly dishes and infers the daily price for the week', () => {
        const menu = parseFoodHallMenu(createWeekHtml(), orderMenu);

        expect(findItem(menu, 'Beef "Yakiniku"', 'Måndag').price).toBe(125);
        expect(findItem(menu, 'Mushroom "Yakiniku"', 'Fredag').price).toBe(115);
        expect(findItem(menu, 'Poke bowl', 'Onsdag').price).toBe(136);
        expect(findItem(menu, 'Vegan thai pumpkin stew', 'Tisdag').price).toBe(105);
        expect(findItem(menu, 'Monday special', 'Måndag').price).toBe(105);
        expect(findItem(menu, 'Spicy Thai fried rice', 'Torsdag').price).toBe(105);
        expect(findItem(menu, 'Friday special', 'Fredag').price).toBe(105);
    });

    test('rejects an order menu that cannot price the daily dishes', () => {
        expect(() => parseFoodHallMenu(createWeekHtml(), { menuTreeItems: [] }))
            .toThrow('Food Hall order menu response contained no priced SEK products');
    });
});

function findItem(menu: MenuItem[], name: string, day: string): MenuItem {
    const item = menu.find((entry) => entry.day === day && entry.name.startsWith(name));
    if (!item) throw new Error(`Missing ${name} for ${day}`);
    return item;
}

function createWeekHtml(): string {
    const weeklyDishes: [string, string][] = [
        ['Poke bowl', 'Choose you topping- Chicken, Salmon, Tofu'],
        ['Vegan thai pumpkin stew with tofu', 'holy basil, spring onion and steamed jasmin rice'],
        ['Beef "Yakiniku"', 'Marinated beef, steamed rice, cabbage salad, edamame beans, Yakiniku sauce, spring onions'],
        ['Mushroom "Yakiniku"', 'Marinated king oyster mushrooms, steamed rice, cabbage salad, edamame beans, Yakiniku sauce, spring onions']
    ];
    const dailyDishes: Record<string, [string, string]> = {
        Måndag: ['Monday special', 'served with rice'],
        Tisdag: ['Tuesday special', 'served with rice'],
        Onsdag: ['Wednesday special', 'served with rice'],
        Torsdag: ['Spicy Thai fried rice with beef mince', 'fried egg, scallions, cashew, and lime'],
        Fredag: ['Friday special', 'served with rice']
    };

    const dishHtml = ([title, description]: [string, string]) => `
        <div class="castit-dish">
            <div class="castit-dish__title"><span class="castit-i18n" data-sv="${title.replace(/"/g, '&quot;')}"></span></div>
            <div class="castit-dish__desc"><span class="castit-i18n" data-sv="${description}"></span></div>
        </div>`;
    const week = weeklyDishes.map(dishHtml).join('');
    const days = Object.entries(dailyDishes).map(([day, dish]) => `
        <section class="castit-day">
            <h3 class="castit-day__title"><span class="castit-i18n" data-sv="${day}"></span></h3>
            ${dishHtml(dish)}
        </section>`).join('');

    return `
        <div class="castit-weekpanel is-active">
            <section class="castit-day castit-day--week">${week}</section>
            ${days}
        </div>`;
}
