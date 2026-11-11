import { scrapeBricksMenu } from './scrapers/bricks';
import { scrapeEatery } from './scrapers/eatery';
import { scrapeEdisonMenu } from './scrapers/edison';
import { scrapeFoodHallMenu } from './scrapers/foodhall';
import { scrapeGrendenMenu } from './scrapers/grenden';
import { scrapeKantinMenu } from './scrapers/kantin';
import { scrapeLinneaBasilikaMenu } from './scrapers/linneabasilika';
import { scrapeRootMenu } from './scrapers/root';
import { scrapeSmakapakina } from './scrapers/smakapakina';
import { scrapeTroppoMenu } from './scrapers/troppo';
import { MenuItem } from './types/menu';

export interface RestaurantDefinition<Key extends string = string> {
    key: Key;
    name: string;
    url: string;
    orderUrl?: string;
    scrape: () => Promise<MenuItem[]>;
}

export const RESTAURANTS = [
    { key: 'edison', name: 'Edison', url: 'https://restaurangedison.se/lunch/', scrape: scrapeEdisonMenu },
    {
        key: 'grenden',
        name: 'Grenden',
        url: 'https://www.nordrest.se/restaurang/grenden/',
        orderUrl: 'https://nordrest-axis.anconorder.com/en/outlet/axis?orderFormat=eat-in&serviceTime=',
        scrape: scrapeGrendenMenu
    },
    {
        key: 'root',
        name: 'Root',
        url: 'https://www.nordrest.se/restaurang/root/',
        orderUrl: 'https://nordrest-axis.anconorder.com/en/outlet/axis-root?orderFormat=eat-in&serviceTime=',
        scrape: scrapeRootMenu
    },
    {
        key: 'foodhall',
        name: 'Food Hall',
        url: 'https://www.nordrest.se/restaurang/food-hall/',
        orderUrl: 'https://nordrest-axis.anconorder.com/en/outlet/axis-food-hall?orderFormat=eat-in&serviceTime=',
        scrape: scrapeFoodHallMenu
    },
    { key: 'bricks', name: 'Bricks Eatery', url: 'https://brickseatery.se/lunch/', scrape: scrapeBricksMenu },
    { key: 'kantin', name: 'Kantin', url: 'https://www.kantinlund.se/', scrape: scrapeKantinMenu },
    { key: 'smakapakina', name: 'Smaka på Kina', url: 'https://www.smakapakina.se/meny', scrape: scrapeSmakapakina },
    { key: 'eatery', name: 'Eatery', url: 'https://eatery.se/anlaggningar/lund', scrape: scrapeEatery },
    { key: 'linneabasilika', name: 'Linnea & Basilika', url: 'https://www.linneabasilika.se/lund-brunnshog/', scrape: scrapeLinneaBasilikaMenu },
    { key: 'troppo', name: 'Troppo', url: 'https://www.troppo.se/lunch', scrape: scrapeTroppoMenu }
] as const satisfies readonly RestaurantDefinition[];

export type RestaurantKey = typeof RESTAURANTS[number]['key'];

export interface RestaurantMenu<Key extends string = RestaurantKey> {
    key: Key;
    name: string;
    url: string;
    orderUrl?: string;
    menu: MenuItem[];
}