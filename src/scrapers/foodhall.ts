import axios from 'axios';
import { MenuItem } from '../types/menu';
import { parseCastitMenu } from '../utils/castit';
import { isFileFixtureUrl, loadHtmlSource, normalizeWhitespace, withScraperRequestDefaults } from '../utils/scraper';
import { SWEDISH_DAYS } from '../utils/days';

const FOOD_HALL_URL = 'https://www.nordrest.se/restaurang/food-hall/';
const FOOD_HALL_FIREBASE_API_KEY = 'AIzaSyAwVPuipbzssJbYeGHnXIyeHjlBVmx4CF8';
const FOOD_HALL_OUTLET_ID = '01d701b2-8354-455e-a05a-6928a591f666';
const FOOD_HALL_MENU_TREE_ID = 'b42d41e6-400a-4e5f-9dbe-9098f6059c94';
const ANCON_API_URL = 'https://core-api.ancon.io/api/v1.2';
const ANCON_CLIENT_VERSION = '2.49.7';
const FIREBASE_TOKEN_MARGIN_MS = 60_000;

interface FirebaseToken {
    idToken: string;
    refreshToken: string;
    expiresAt: number;
}

interface AnconProduct {
    name: string;
    description: string;
    price: number;
}

interface AnconMenuResponse {
    menuTreeItems?: unknown;
}

let firebaseToken: FirebaseToken | null = null;
let firebaseTokenRequest: Promise<string> | null = null;

export async function scrapeFoodHallMenu(fixtureUrl?: string, orderMenuFixture?: unknown): Promise<MenuItem[]> {
    const html = await loadHtmlSource(fixtureUrl, FOOD_HALL_URL);

    if (orderMenuFixture !== undefined) {
        return parseFoodHallMenu(html, orderMenuFixture);
    }

    if (isFileFixtureUrl(fixtureUrl)) {
        return parseCastitMenu(html);
    }

    return parseFoodHallMenu(html, await fetchOrderMenu());
}

export function parseFoodHallMenu(html: string, response: unknown): MenuItem[] {
    const menu = parseCastitMenu(html);
    const products = extractAnconProducts(response);
    const daysByDish = new Map<string, Set<string>>();

    for (const item of menu) {
        const days = daysByDish.get(item.name) ?? new Set<string>();
        days.add(item.day);
        daysByDish.set(item.name, days);
    }

    const weeklyDishes = new Set(
        [...daysByDish]
            .filter(([, days]) => days.size === SWEDISH_DAYS.length)
            .map(([name]) => name)
    );
    const weeklyPrices = new Map<string, number>();
    const dailyPrices = new Set<number>();

    for (const name of daysByDish.keys()) {
        const product = findMatchingProduct(name, products);

        if (weeklyDishes.has(name)) {
            if (!product) {
                throw new Error(`Could not find a Food Hall order price for weekly dish "${name}"`);
            }
            weeklyPrices.set(name, product.price);
        } else if (product) {
            dailyPrices.add(product.price);
        }
    }

    if (dailyPrices.size !== 1) {
        throw new Error(`Expected one Food Hall daily price, found ${dailyPrices.size}`);
    }

    const dailyPrice = [...dailyPrices][0];
    return menu.map((item) => ({
        ...item,
        price: weeklyDishes.has(item.name) ? weeklyPrices.get(item.name) ?? null : dailyPrice
    }));
}

function extractAnconProducts(value: unknown): AnconProduct[] {
    if (!isRecord(value) || !Array.isArray(value.menuTreeItems)) {
        throw new Error('Invalid Food Hall order menu response');
    }

    const products: AnconProduct[] = [];

    for (const group of value.menuTreeItems) {
        if (!isRecord(group) || !Array.isArray(group.items)) continue;

        for (const item of group.items) {
            if (!isRecord(item) || !isRecord(item.mainVariantPrice)) continue;
            const { productDescription, mainVariantPrice } = item;

            if (
                typeof item.productName === 'string' &&
                typeof productDescription === 'string' &&
                typeof mainVariantPrice.unitPrice === 'number' &&
                Number.isFinite(mainVariantPrice.unitPrice) &&
                mainVariantPrice.unitPriceCurrency === 'SEK'
            ) {
                products.push({
                    name: item.productName,
                    description: productDescription,
                    price: mainVariantPrice.unitPrice
                });
            }
        }
    }

    if (products.length === 0) {
        throw new Error('Food Hall order menu response contained no priced SEK products');
    }

    return products;
}

function findMatchingProduct(dish: string, products: AnconProduct[]): AnconProduct | null {
    const normalizedDish = normalizeForMatch(dish);
    const normalizedTitle = normalizeForMatch(dish.split(',')[0]);
    const matches = products.filter(({ name, description }) =>
        normalizeForMatch(description).includes(normalizedDish) ||
        normalizeForMatch(name) === normalizedTitle
    );

    if (matches.length > 1) {
        throw new Error(`Multiple Food Hall order products matched dish "${dish}"`);
    }

    return matches[0] ?? null;
}

function normalizeForMatch(value: string): string {
    return normalizeWhitespace(value)
        .toLocaleLowerCase('sv-SE')
        .replace(/[^a-z0-9åäö]+/g, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

async function fetchOrderMenu(): Promise<unknown> {
    const idToken = await getFirebaseIdToken();
    const response = await axios.get<AnconMenuResponse>(
        `${ANCON_API_URL}/outlets/${FOOD_HALL_OUTLET_ID}/menutrees/${FOOD_HALL_MENU_TREE_ID}/hierarchy`,
        withScraperRequestDefaults({
            params: {
                orderFormats: 0,
                purchaseOrderFormat: 1,
                systemVisibility: 5,
                orderTime: new Date().toISOString().slice(0, 19)
            },
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${idToken}`,
                Client: 'ancon order web',
                'Client-Version': ANCON_CLIENT_VERSION
            }
        })
    );

    return response.data;
}

function getFirebaseIdToken(): Promise<string> {
    if (firebaseToken && firebaseToken.expiresAt > Date.now() + FIREBASE_TOKEN_MARGIN_MS) {
        return Promise.resolve(firebaseToken.idToken);
    }

    if (!firebaseTokenRequest) {
        firebaseTokenRequest = refreshOrCreateFirebaseToken().finally(() => {
            firebaseTokenRequest = null;
        });
    }

    return firebaseTokenRequest;
}

async function refreshOrCreateFirebaseToken(): Promise<string> {
    if (firebaseToken) {
        const response = await axios.post<unknown>(
            `https://securetoken.googleapis.com/v1/token?key=${FOOD_HALL_FIREBASE_API_KEY}`,
            new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: firebaseToken.refreshToken
            }).toString(),
            withScraperRequestDefaults({
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            })
        );
        const body = response.data;
        if (
            !isRecord(body) ||
            typeof body.id_token !== 'string' ||
            typeof body.refresh_token !== 'string' ||
            typeof body.expires_in !== 'string'
        ) {
            throw new Error('Invalid Firebase token refresh response for Food Hall');
        }

        firebaseToken = {
            idToken: body.id_token,
            refreshToken: body.refresh_token,
            expiresAt: Date.now() + Number(body.expires_in) * 1000
        };
        return firebaseToken.idToken;
    }

    const response = await axios.post<unknown>(
        `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FOOD_HALL_FIREBASE_API_KEY}`,
        { returnSecureToken: true },
        withScraperRequestDefaults({
            headers: { 'Content-Type': 'application/json' }
        })
    );
    const body = response.data;
    if (
        !isRecord(body) ||
        typeof body.idToken !== 'string' ||
        typeof body.refreshToken !== 'string' ||
        typeof body.expiresIn !== 'string'
    ) {
        throw new Error('Invalid Firebase anonymous sign-in response for Food Hall');
    }

    firebaseToken = {
        idToken: body.idToken,
        refreshToken: body.refreshToken,
        expiresAt: Date.now() + Number(body.expiresIn) * 1000
    };
    return firebaseToken.idToken;
}
