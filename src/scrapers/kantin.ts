import * as cheerio from 'cheerio';
import { MenuItem } from '../types/menu';
import { extractLeadingDay, forEachDay, SwedishDay } from '../utils/days';
import { normalizeWhitespace, scrapeHtmlMenu, splitNormalizedLines } from '../utils/scraper';

const WEEKLY_LABELS = ['Veckans vegetariska', 'Månadens alternativ'] as const;
const KANTIN_DAILY_LUNCH_PRICE = 149;
const KANTIN_WEEKLY_VEGETARIAN_PRICE = 149;
const KANTIN_MONTHLY_ALTERNATIVE_PRICE = 159;

type Heading =
    | { day: SwedishDay; text: string }
    | { label: typeof WEEKLY_LABELS[number]; text: string };

const parseHeading = (line: string): Heading | null => {
    const label = WEEKLY_LABELS.find((value) => line.toLowerCase().startsWith(value.toLowerCase()));
    if (label) {
        return { label, text: line.slice(label.length).replace(/^\s*[-–—:]\s*/, '').trim() };
    }
    return extractLeadingDay(line);
};

const parseKantinLines = (lines: string[]): MenuItem[] => {
    const menuItems: MenuItem[] = [];

    for (const category of ['daily', ...WEEKLY_LABELS] as const) {
        for (let i = 0; i < lines.length;) {
            const heading = parseHeading(lines[i++]);
            if (!heading) {
                continue;
            }

            const descriptionParts = [heading.text];
            while (i < lines.length && !parseHeading(lines[i])) {
                descriptionParts.push(lines[i++]);
            }

            const description = normalizeWhitespace(descriptionParts.join(' '));
            if (!description) {
                continue;
            }

            if ('day' in heading && category === 'daily') {
                menuItems.push({ name: description, price: KANTIN_DAILY_LUNCH_PRICE, day: heading.day });
            } else if ('label' in heading && category === heading.label) {
                menuItems.push(...forEachDay({
                    name: `${heading.label}: ${description}`,
                    price: heading.label === 'Månadens alternativ'
                        ? KANTIN_MONTHLY_ALTERNATIVE_PRICE
                        : KANTIN_WEEKLY_VEGETARIAN_PRICE
                }));
            }
        }
    }
    return menuItems;
};

export const parseKantinMenuFromHtml = (html: string): MenuItem[] => {
    const $ = cheerio.load(html);
    const menuHeading = $('h1').filter((_, element) => {
        const text = normalizeWhitespace($(element).text());
        return text.toLowerCase().startsWith('meny');
    }).first();

    const headingRoot = menuHeading.closest('div');
    const menuRoot = (headingRoot.length > 0 ? headingRoot : $('body')).clone();
    menuRoot.find('script, style').remove();
    menuRoot.find('br').replaceWith('\n');
    menuRoot.find('p, div, h1, h2, h3, li').prepend('\n').append('\n');
    menuRoot.find('strong, b').prepend('\n').append(' ');
    return parseKantinLines(splitNormalizedLines(menuRoot.text()));
};

export const scrapeKantinMenu = async (fixtureUrl?: string): Promise<MenuItem[]> => {
    return scrapeHtmlMenu({
        fixtureUrl,
        url: 'https://www.kantinlund.se/',
        parseHtml: parseKantinMenuFromHtml
    });
};