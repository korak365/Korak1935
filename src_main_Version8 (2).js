// Apify SDK - toolkit for building Apify Actors (https://docs.apify.com/sdk/js/)
import { Actor } from 'apify';
import { CheerioCrawler, Dataset } from 'crawlee';

// Initialize Actor runtime
await Actor.init();

// Input defined in .actor/input_schema.json
const {
    startUrls = ['https://weworkremotely.com', 'https://remoteok.com', 'https://remotive.com'],
    sites = ['weworkremotely', 'remoteok', 'remotive'],
    maxRequestsPerCrawl = 300
} = (await Actor.getInput()) ?? {};

// Proxy configuration (recommended for production)
const proxyConfiguration = await Actor.createProxyConfiguration();

// This is a fast Cheerio-based crawler suitable for static pages.
// If any target site requires JS rendering, create a PlaywrightCrawler variant.
const crawler = new CheerioCrawler({
    proxyConfiguration,
    maxRequestsPerCrawl,
    async requestHandler({ enqueueLinks, request, $, log }) {
        log.info('Processing', { url: request.loadedUrl });

        // Enqueue job detail links and internal listing pages
        try {
            await enqueueLinks({
                globs: ['**/remote-jobs/**', '**/jobs/**', '**/remotes/**', '**/job/**', '**/positions/**', '**/listing/**']
            });
        } catch (err) {
            log.warning('enqueueLinks failed', { error: err.message });
        }

        const results = [];

        // Heuristic extraction for common remote job board listing structures.
        // Update selectors for each site as you refine parsing.
        $('.job, .job-listing, .feature, .job-listing-item, .job-row, article').each((i, el) => {
            try {
                const $el = $(el);
                // Title extraction fallbacks
                const title = $el.find('.title, h2, h3, .job-title, .position').first().text().trim() || null;
                // Company extraction fallbacks
                const company = $el.find('.company, .company-name, .companyLink, .company-title').first().text().trim() || null;
                // Location (often 'Remote')
                const location = $el.find('.location, .meta, .job-location').first().text().trim() || 'Remote';
                // Posted text or date
                const postedText = $el.find('.date, .time, .posted, .job-date').first().text().trim() || null;
                // Link to job detail
                const anchor = $el.find('a[href]').first();
                const href = anchor.attr('href') || '';
                const url = href.startsWith('http') ? href : (href ? new URL(href, request.loadedUrl).toString() : request.loadedUrl);
                const source = request.loadedUrl.includes('weworkremotely') ? 'weworkremotely' : request.loadedUrl.includes('remoteok') ? 'remoteok' : request.loadedUrl.includes('remotive') ? 'remotive' : 'unknown';

                if (title && url) {
                    results.push({
                        title,
                        company,
                        location,
                        postedText,
                        url,
                        source,
                        fetchedAt: new Date().toISOString()
                    });
                }
            } catch (e) {
                // ignore item parse errors
            }
        });

        // If no listing-style nodes matched, try to extract detail page fields
        if (results.length === 0) {
            const title = $('h1, .job-title, .title').first().text().trim() || null;
            if (title) {
                const company = $('.company, .job-company, .company-name').first().text().trim() || null;
                const location = $('.location, .job-location').first().text().trim() || 'Remote';
                const postedText = $('.date, .posted').first().text().trim() || null;
                results.push({
                    title,
                    company,
                    location,
                    postedText,
                    url: request.loadedUrl,
                    source: request.loadedUrl.includes('weworkremotely') ? 'weworkremotely' : request.loadedUrl.includes('remoteok') ? 'remoteok' : request.loadedUrl.includes('remotive') ? 'remotive' : 'unknown',
                    fetchedAt: new Date().toISOString()
                });
            }
        }

        for (const item of results) {
            log.info('Saving job', { title: item.title, company: item.company, url: item.url });
            await Dataset.pushData(item);
        }
    },
});

await crawler.run(startUrls);

await Actor.exit();