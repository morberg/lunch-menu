import type { Server } from 'http';
import { AddressInfo } from 'net';

jest.mock('../../src/services/menu-service', () => ({
    getMenus: jest.fn()
}));

jest.mock('../../src/services/fredagskaka', () => ({
    getFridayCake: jest.fn()
}));

import { getMenus } from '../../src/services/menu-service';
import { getFridayCake } from '../../src/services/fredagskaka';
import { app } from '../../src/web/app';

const getMenusMock = getMenus as jest.MockedFunction<typeof getMenus>;
const getFridayCakeMock = getFridayCake as jest.MockedFunction<typeof getFridayCake>;

async function requestApp(path: string, method: string = 'GET'): Promise<Response> {
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;

    try {
        return await fetch(`http://127.0.0.1:${port}${path}`, { method });
    } finally {
        await closeServer(server);
    }
}

function closeServer(server: Server): Promise<void> {
    return new Promise((resolve, reject) => {
        server.close((error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
}

describe('web application', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getFridayCakeMock.mockResolvedValue(null);
    });

    test('serves the page with safely serialized initial data and a Vercel cache lifetime', async () => {
        getMenusMock.mockResolvedValue([
            {
                key: 'edison',
                name: 'Edison',
                url: 'https://restaurangedison.se/lunch/',
                menu: [{ name: '</script><script>window.injected = true</script>', day: 'Måndag', price: 100 }]
            },
            {
                key: 'foodhall',
                name: 'Food Hall',
                url: 'https://www.nordrest.se/restaurang/food-hall/',
                orderUrl: 'https://nordrest-axis.anconorder.com/en/outlet/axis-food-hall?orderFormat=eat-in&serviceTime=',
                menu: []
            }
        ]);
        getFridayCakeMock.mockResolvedValue({
            Kaka: '</script><script>window.injected = true</script>',
            URL: 'https://fredagskakan.se/example.jpg',
            Year: 2026,
            Week: 32
        });

        const response = await requestApp('/');

        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toMatch(/^public, max-age=0, s-maxage=\d+$/);
        const html = await response.text();
        expect(html).toContain('window.INITIAL_MENUS =');
        expect(html).toContain('window.FREDAGSKAKA =');
        expect(html).toContain('id="fredagskaka-banner"');
        expect(html).toContain('\\u003c/script\\u003e');
        expect(html).not.toContain('</script><script>window.injected = true</script>');
        expect(html).toContain('https://nordrest-axis.anconorder.com/en/outlet/axis-food-hall?orderFormat=eat-in\\u0026serviceTime=');
        expect(html).toContain('.restaurant.collapsed .order-btn');
    });

    test('returns a server error when menu loading fails', async () => {
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        getMenusMock.mockRejectedValue(new Error('cache unavailable'));

        const response = await requestApp('/');

        expect(response.status).toBe(500);
        await expect(response.text()).resolves.toBe('Kunde inte ladda menyer. Försök igen senare.');
        errorSpy.mockRestore();
    });

    test('creates restaurant header with order button after the restaurant name when orderUrl is present', async () => {
        getMenusMock.mockResolvedValue([]);
        const response = await requestApp('/');
        const html = await response.text();

        interface MockElement {
            tag: string;
            className: string;
            dataset: Record<string, string>;
            attributes: Record<string, string>;
            children: MockElement[];
            textContent: string;
            href?: string;
            target?: string;
            rel?: string;
            setAttribute(k: string, v: string): void;
            getAttribute(k: string): string | undefined;
            appendChild(child: MockElement): MockElement;
            append(...items: (MockElement | string)[]): void;
        }

        function createElement(tag: string): MockElement {
            return {
                tag,
                className: '',
                dataset: {},
                attributes: {},
                children: [],
                textContent: '',
                setAttribute(k: string, v: string) { this.attributes[k] = v; },
                getAttribute(k: string) { return this.attributes[k]; },
                appendChild(child: MockElement) { this.children.push(child); return child; },
                append(...items: (MockElement | string)[]) {
                    for (const item of items) {
                        if (typeof item === 'string') {
                            this.children.push({ tag: '#text', textContent: item } as MockElement);
                        } else {
                            this.children.push(item);
                        }
                    }
                }
            };
        }

        const mockDocument = {
            createElement,
            createTextNode(text: string) { return { tag: '#text', textContent: text } as MockElement; }
        };
        const collapsed = new Set<string>();

        const headerFnMatch = html.match(/function createRestaurantHeader\(r, hasUniformPrice, uniformPrice\) \{[\s\S]*?\n            \}/);
        expect(headerFnMatch).not.toBeNull();

        const renderHeader = new Function(
            'collapsed',
            'document',
            'r',
            'hasUniformPrice',
            'uniformPrice',
            `${headerFnMatch![0]}\nreturn createRestaurantHeader(r, hasUniformPrice, uniformPrice);`
        );

        const foodHallHeader = renderHeader(collapsed, mockDocument, {
            key: 'foodhall',
            name: 'Food Hall',
            url: 'https://www.nordrest.se/restaurang/food-hall/',
            orderUrl: 'https://nordrest-axis.anconorder.com/en/outlet/axis-food-hall?orderFormat=eat-in&serviceTime='
        }, false, null) as MockElement;

        const titleWrap = foodHallHeader.children.find((c) => c.className === 'restaurant-title-wrap');
        expect(titleWrap).toBeDefined();

        const strongTitle = titleWrap!.children.find((c) => c.tag === 'strong');
        expect(strongTitle).toBeDefined();

        const restLink = strongTitle!.children.find((c) => c.className === 'restaurant-link');
        expect(restLink).toMatchObject({
            textContent: 'Food Hall',
            href: 'https://www.nordrest.se/restaurang/food-hall/'
        });

        const orderBtn = foodHallHeader.children.find((c) => c.className === 'order-btn');
        expect(orderBtn).toMatchObject({
            tag: 'a',
            className: 'order-btn',
            textContent: 'Beställ',
            href: 'https://nordrest-axis.anconorder.com/en/outlet/axis-food-hall?orderFormat=eat-in&serviceTime='
        });
        expect(orderBtn!.target).toBeUndefined();
    });
});