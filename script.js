let hashScrolled = false; // see end of the listings render
let cardsRevealed = false; // cards animate in once, not on every filter change
// Team Utah Commercial Property Website
// Using real data from listings.json

// Property data storage
let allProperties = [];
let filteredProperties = [];

// DOM Elements
const propertiesGrid = document.getElementById('propertiesGrid');
const propertyCount = document.getElementById('propertyCount');
const loadingElement = document.getElementById('loading');
const noResultsElement = document.getElementById('noResults');
const typeFilter = document.getElementById('typeFilter');
const priceFilter = document.getElementById('priceFilter');
const searchFilter = document.getElementById('searchFilter');
const sortFilter = document.getElementById('sortFilter');

// Color mapping for property types
const typeColors = {
    'Retail': '#667eea',
    'RETAIL': '#667eea',
    'Res. Land': '#38a169',
    'Retail Land': '#38a169',
    'Industrial Land': '#d69e2e',
    'Commercial Land': '#d69e2e',
    'Ag. Land': '#38a169',
    'IND': '#764ba2',
    'Industrial': '#764ba2',
    'OFFICE': '#3182ce',
    'Office': '#3182ce',
    'FARM': '#38a169',
    'Farm': '#38a169',
    'Agricultural': '#38a169',
    'Income': '#dd6b20',
    'Commercial': '#4a5568',
    'default': '#4a5568'
};

// Type display names
const typeNames = {
    'Retail': 'Retail',
    'RETAIL': 'Retail',
    'Res. Land': 'Residential Land',
    'Retail Land': 'Retail Land',
    'Industrial Land': 'Industrial Land',
    'Commercial Land': 'Commercial Land',
    'Ag. Land': 'Agricultural Land',
    'IND': 'Industrial',
    'Industrial': 'Industrial',
    'OFFICE': 'Office',
    'Office': 'Office',
    'FARM': 'Farm',
    'Farm': 'Farm',
    'Agricultural': 'Agricultural',
    'Income': 'Income',
    'Commercial': 'Commercial'
};

// Land types that should show acres
const landTypes = ['Res. Land', 'Retail Land', 'Industrial Land', 'Commercial Land', 'Ag. Land', 'Agricultural Land'];

// Card grids use 640px thumbnails (generated alongside the originals under
// thumbs/) so the homepage doesn't download 20+ MB of full-res photos.
// Detail pages keep using the original photo.
function thumbUrl(photoPath) {
    if (!photoPath || !photoPath.startsWith('photos/')) return photoPath;
    return photoPath.replace(/^photos\//, 'thumbs/').replace(/\.(png|jpe?g)$/i, '.jpg');
}

// Check if a status means pending / under contract
function isPendingStatus(status) {
    if (!status) return false;
    const s = String(status).toLowerCase();
    return s.includes('under contract') || s.includes('pending');
}

// Display rule: closed/sold deals ALWAYS show "SOLD"; leased deals ALWAYS show
// "LEASED". Everything else (Pending, Under Contract, etc.) is shown as-is.
// This normalizes the raw status from the data so the badge is always consistent.
function displayStatusLabel(status) {
    if (!status) return '';
    const s = String(status).toLowerCase();
    if (s.includes('lease')) return 'LEASED';
    if (s.includes('closed') || s.includes('sold')) return 'SOLD';
    return status;
}

// 'SOLD' or 'LEASED' only when the data says so; '' when it doesn't.
function dealKind(status) {
    const label = displayStatusLabel(status);
    return label === 'SOLD' || label === 'LEASED' ? label : '';
}

// Initialize the application
async function init() {
    console.log('Team Utah Commercial website initializing...');

    setupEventListeners();

    const retryBtn = document.getElementById('retryLoadBtn');
    if (retryBtn) retryBtn.addEventListener('click', loadPropertiesWithRetry);

    await loadPropertiesWithRetry();
}

// Fetch with a small number of retries (exponential backoff) so a transient
// network blip doesn't leave visitors staring at an empty listings page.
async function fetchWithRetry(url, attempts = 3, baseDelayMs = 600) {
    let lastError;
    for (let i = 0; i < attempts; i++) {
        try {
            const response = await fetch(url, { cache: 'no-cache' });
            if (!response.ok) throw new Error(`Network response was not ok (${response.status})`);
            return await response.json();
        } catch (error) {
            lastError = error;
            if (i < attempts - 1) {
                await new Promise(resolve => setTimeout(resolve, baseDelayMs * Math.pow(2, i)));
            }
        }
    }
    throw lastError;
}

// Load properties, showing a distinct error state (with retry) on failure
// rather than silently rendering an empty "no results" grid.
async function loadPropertiesWithRetry() {
    const loadErrorElement = document.getElementById('loadError');
    loadingElement.style.display = '';
    if (loadErrorElement) loadErrorElement.style.display = 'none';
    propertiesGrid.style.display = 'none';

    try {
        await loadProperties();
        filterAndRenderProperties();
        loadingElement.style.display = 'none';
    } catch (error) {
        console.error('Failed to load listings after retries:', error);
        loadingElement.style.display = 'none';
        propertiesGrid.style.display = 'none';
        if (noResultsElement) noResultsElement.style.display = 'none';
        if (loadErrorElement) loadErrorElement.style.display = 'block';
    }
}

// Load properties from real data
async function loadProperties() {
    const rawData = await fetchWithRetry('real-listings.json');

    allProperties = rawData.map((item, index) => {
            // Format price. An explicit priceDisplay in the data always wins —
            // that's how "Undisclosed" / "Call for Pricing" listings are set.
            let priceFormatted = 'Call for pricing';
            if (item.priceDisplay && String(item.priceDisplay).trim() !== '') {
                priceFormatted = item.priceDisplay;
            } else if (item.price) {
                if (typeof item.price === 'number') {
                    if (item.section === 'FOR LEASE') {
                        priceFormatted = `$${item.price.toFixed(2)}/SF/YR`;
                    } else {
                        priceFormatted = `$${item.price.toLocaleString()}`;
                    }
                } else if (typeof item.price === 'string' && item.price.trim() !== '') {
                    priceFormatted = item.price;
                }
            }

            // Determine if this is a land type
            const isLandType = landTypes.includes(item.type);

            // Format acres or SF if available (SF takes priority)
            let acresFormatted = '';
            let acresLabel = 'Acres';
            if (item.sfDisplay) {
                acresFormatted = item.sfDisplay;
                acresLabel = 'Square Feet';
            } else if (item.acresDisplay) {
                acresFormatted = item.acresDisplay;
            } else if (item.sf && typeof item.sf === 'number') {
                acresFormatted = `${item.sf.toLocaleString()}`;
                acresLabel = 'Square Feet';
            } else if (item.acres && typeof item.acres === 'number') {
                acresFormatted = `${item.acres.toLocaleString()}`;
            }

            // Clean up type for filtering
            const cleanType = item.type ? item.type.trim() : 'Unknown';

            return {
                id: index + 1,
                address: String(item.address || 'Address not available'),
                lot: item.lot ? String(item.lot) : '',
                type: cleanType,
                section: item.section || 'FOR SALE',
                status: item.status || '',
                price: item.price || 0,
                priceFormatted: priceFormatted,
                acres: item.acres,
                acresFormatted: acresFormatted,
                acresLabel: acresLabel,
                isLandType: isLandType,
                omLink: item.om || '#',
                crexiLink: item.crexi || '#',
                wfrmlsLink: item.wfrmls || '#',
                hasOM: !!(item.om && item.om.trim() !== '' && !item.om.startsWith('Put link')),
                hasCrexi: !!(item.crexi && item.crexi.trim() !== '' && !item.crexi.startsWith('Put link')),
                hasWfrmls: !!(item.wfrmls && item.wfrmls.trim() !== '' && !item.wfrmls.startsWith('Put link')),
                imageUrl: item.photo ? thumbUrl(item.photo) : getImageForType(cleanType)
            };
        });

    console.log(`Loaded ${allProperties.length} real properties`);

    // Populate type filter (only FOR SALE and FOR LEASE)
    populateTypeFilter();
    injectListingsSchema();
    updateHeroStats();
    renderDealStrip();
}

// "Sold & Leased by Our Team": a slow-moving strip of closed deals, built from the data.
// Only deals tagged sold or leased are listed. It pauses on hover, on keyboard focus and with
// its own button, and sits still (scrollable) for visitors who turn motion off.
function renderDealStrip() {
    const strip = document.getElementById('dealStrip');
    const track = document.getElementById('dealStripTrack');
    if (!strip || !track) return;
    const deals = allProperties.filter(p => p.section === 'PAST PROJECTS' && dealKind(p.status));
    if (deals.length < 3) { strip.hidden = true; return; }

    const buildSet = (copy) => {
        const set = document.createElement('div');
        set.className = 'deal-strip-set';
        if (copy) set.setAttribute('aria-hidden', 'true');
        deals.forEach(p => {
            const a = document.createElement('a');
            a.className = 'deal-strip-item';
            a.href = '#past-projects-section';
            if (copy) a.tabIndex = -1;
            const kind = document.createElement('span');
            const k = dealKind(p.status);
            kind.className = 'deal-kind deal-kind-' + k.toLowerCase();
            kind.textContent = k;
            a.appendChild(kind);
            a.appendChild(document.createTextNode(' ' + p.address));
            set.appendChild(a);
        });
        return set;
    };
    track.innerHTML = '';
    track.appendChild(buildSet(false));
    const reduced = window.TUCMotion ? TUCMotion.reduced : window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.hidden = false;
    if (reduced) { strip.classList.add('is-still'); return; }
    track.appendChild(buildSet(true)); // second copy makes the loop seamless
    // steady reading speed (~40px a second), whatever the number of deals
    const setWidth = track.firstChild.getBoundingClientRect().width;
    track.style.setProperty('--deal-dur', Math.max(20, Math.round(setWidth / 40)) + 's');
    strip.classList.add('is-moving');

    const btn = document.getElementById('dealStripToggle');
    if (btn) {
        btn.hidden = false;
        btn.addEventListener('click', () => {
            const paused = strip.classList.toggle('is-paused');
            btn.setAttribute('aria-pressed', String(paused));
            btn.setAttribute('aria-label', paused ? 'Play the moving list of deals' : 'Pause the moving list of deals');
            btn.innerHTML = paused ? '<i class="fas fa-play" aria-hidden="true"></i>' : '<i class="fas fa-pause" aria-hidden="true"></i>';
        });
    }
}

// Fill the hero stat strip with live numbers from the data
function updateHeroStats() {
    const active = allProperties.filter(p => p.section !== 'PAST PROJECTS');
    // Count each site's acres once. The same land can be listed twice (for
    // sale, and for lease as "<address> - Units 1 & 2"), so key on the
    // address before any " - " suffix. Pending listings still count.
    const acreSites = new Set();
    const acres = active.reduce((sum, p) => {
        if (typeof p.acres !== 'number') return sum;
        const site = String(p.address).split(' - ')[0].trim().toLowerCase();
        if (acreSites.has(site)) return sum;
        acreSites.add(site);
        return sum + p.acres;
    }, 0);
    // Pending / Under Contract listings have their own section, so they
    // don't count toward "Active Listings".
    const activeNotPending = active.filter(p => !isPendingStatus(p.status));
    const elListings = document.getElementById('stat-listings');
    const elAcres = document.getElementById('stat-acres');
    const M = window.TUCMotion;
    if (M) {
        M.countUp(elListings, activeNotPending.length);
        M.countUp(elAcres, Math.round(acres), { suffix: '+' });
        const elServed = document.getElementById('stat-served');
        if (elServed) M.countUp(elServed, parseInt(elServed.dataset.count, 10));
        return;
    }
    if (elListings) elListings.textContent = activeNotPending.length;
    if (elAcres) elAcres.textContent = Math.round(acres).toLocaleString() + '+';
}

// Hero numbers start at 0 and count up once the listings arrive (motion.js).
if (window.TUCMotion) {
    ['stat-listings', 'stat-acres', 'stat-served'].forEach(id => TUCMotion.prime(document.getElementById(id)));
}

// Inject schema.org ItemList structured data for active listings so search
// engines can surface individual properties (address, price, type) in results.
function injectListingsSchema() {
    const active = allProperties.filter(p => p.section !== 'PAST PROJECTS' && !isPendingStatus(p.status));
    if (active.length === 0) return;

    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "itemListElement": active.map((p, i) => ({
            "@type": "ListItem",
            "position": i + 1,
            "item": {
                "@type": "RealEstateListing",
                "name": p.address,
                "url": `https://teamutahcommercial.com/listing.html?address=${encodeURIComponent(p.address)}`,
                ...(typeof p.price === 'number' && p.price > 0 ? {
                    "offers": {
                        "@type": "Offer",
                        "price": p.price,
                        "priceCurrency": "USD"
                    }
                } : {})
            }
        }))
    };

    let schemaScript = document.getElementById('listings-schema');
    if (!schemaScript) {
        schemaScript = document.createElement('script');
        schemaScript.type = 'application/ld+json';
        schemaScript.id = 'listings-schema';
        document.head.appendChild(schemaScript);
    }
    schemaScript.textContent = JSON.stringify(itemListSchema);
}

// Get appropriate image based on property type
function getImageForType(type) {
    const typeLower = type.toLowerCase();
    
    if (typeLower.includes('land')) {
        return 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
    } else if (typeLower.includes('retail')) {
        return 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
    } else if (typeLower.includes('industrial') || typeLower.includes('ind')) {
        return 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
    } else if (typeLower.includes('office')) {
        return 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
    } else if (typeLower.includes('farm') || typeLower.includes('agricultural')) {
        return 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
    }
    
    // Default image
    return 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80';
}

// Populate type filter dropdown
function populateTypeFilter() {
    // Get unique types
    const types = [...new Set(allProperties.map(p => p.type).filter(t => t))];
    
    // Clear existing options except "All"
    while (typeFilter.options.length > 1) {
        typeFilter.remove(1);
    }
    
    // Add type options
    types.sort().forEach(type => {
        const option = document.createElement('option');
        option.value = type;
        option.textContent = typeNames[type] || type;
        typeFilter.appendChild(option);
    });
}

// Set up event listeners for filters
function setupEventListeners() {
    typeFilter.addEventListener('change', filterAndRenderProperties);
    priceFilter.addEventListener('change', filterAndRenderProperties);
    searchFilter.addEventListener('input', debounce(filterAndRenderProperties, 300));
    sortFilter.addEventListener('change', filterAndRenderProperties);
}

// Debounce function for search input
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Filter properties based on current filter values
function filterProperties() {
    const typeValue = typeFilter.value;
    const priceValue = priceFilter.value;
    const searchValue = searchFilter.value.toLowerCase();
    
    filteredProperties = allProperties.filter(property => {
        // Past Projects are never filtered — always shown at the bottom
        if (property.section === 'PAST PROJECTS') return false;
        // Pending / Under Contract go to their own section below
        if (isPendingStatus(property.status)) return false;

        // Type filter
        if (typeValue !== 'all' && property.type !== typeValue) {
            return false;
        }

        // Price filter (only for properties with numeric prices > 0)
        if (priceValue !== 'all' && property.price && typeof property.price === 'number' && property.price > 0) {
            const maxPrice = parseInt(priceValue);
            if (property.price > maxPrice) {
                return false;
            }
        }

        // Search filter - search multiple fields
        if (searchValue) {
            const searchFields = [
                property.address.toLowerCase(),
                property.type.toLowerCase()
            ];

            if (!searchFields.some(field => field.includes(searchValue))) {
                return false;
            }
        }

        return true;
    });

    const sortValue = sortFilter.value;
    filteredProperties.sort((a, b) => {
        const priceA = a.price || 0;
        const priceB = b.price || 0;
        return sortValue === 'low-high' ? priceA - priceB : priceB - priceA;
    });
}

// Render filtered properties to the grid
function renderProperties() {
    propertiesGrid.innerHTML = '';
    
    const pastProjects = allProperties.filter(p => p.section === 'PAST PROJECTS');

    if (filteredProperties.length === 0 && pastProjects.length === 0) {
        noResultsElement.style.display = 'block';
        propertiesGrid.style.display = 'none';
        propertyCount.textContent = '0';
        return;
    }

    noResultsElement.style.display = 'none';
    propertiesGrid.style.display = 'grid';
    propertyCount.textContent = filteredProperties.length;
    
    // Group by section
    const forSale = filteredProperties.filter(p => p.section === 'FOR SALE');
    const forLease = filteredProperties.filter(p => p.section === 'FOR LEASE');

    // Render FOR SALE section
    if (forSale.length > 0) {
        const sectionHeader = document.createElement('div');
        sectionHeader.className = 'section-header';
        sectionHeader.id = 'for-sale';
        sectionHeader.innerHTML = '<h3>For Sale</h3>';
        propertiesGrid.appendChild(sectionHeader);

        forSale.forEach(property => {
            const card = createPropertyCard(property);
            propertiesGrid.appendChild(card);
        });
    }

    // Render FOR LEASE section
    if (forLease.length > 0) {
        const sectionHeader = document.createElement('div');
        sectionHeader.className = 'section-header';
        sectionHeader.id = 'for-lease';
        sectionHeader.innerHTML = '<h3>For Lease</h3>';
        propertiesGrid.appendChild(sectionHeader);

        forLease.forEach(property => {
            const card = createPropertyCard(property);
            propertiesGrid.appendChild(card);
        });
    }

    // Render Recently Pending section (not filtered by other filters)
    renderPendingSection();
    const revealNow = !cardsRevealed && window.TUCMotion;

    // Render PAST PROJECTS section into its own dedicated grid
    const pastProjectsGrid = document.getElementById('pastProjectsGrid');
    const pastProjectsOuter = document.getElementById('past-projects-section');
    if (pastProjectsGrid) {
        pastProjectsGrid.innerHTML = '';
        if (pastProjects.length > 0) {
            if (pastProjectsOuter) pastProjectsOuter.style.display = '';
            pastProjects.forEach(property => {
                const card = createPropertyCard(property);
                card.classList.add('past-project-card');
                pastProjectsGrid.appendChild(card);
            });
        } else {
            if (pastProjectsOuter) pastProjectsOuter.style.display = 'none';
        }
    }

    // Cards fade and rise in as they scroll into view, the first time the page draws them
    if (revealNow) {
        cardsRevealed = true;
        TUCMotion.reveal(document.querySelectorAll('#propertiesGrid .property-card, #pendingGrid .property-card, #pastProjectsGrid .property-card, .team-member'));
        // red accent bars grow in under the headings, and SOLD / LEASED stamps land on closed deals
        document.querySelectorAll('.section-header, .pending-section h2, .team-section h2, .deal-stamp')
            .forEach(el => TUCMotion.drawOnView(el));
    }

    // Header menu links (#for-sale, #for-lease, #past-projects-section, #team-section) point at
    // content that only exists once listings load, so scroll there after the first render.
    if (!hashScrolled && location.hash) {
        hashScrolled = true;
        const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) {
            // Jump straight there: a smooth scroll during page load overshoots the target
            const root = document.documentElement;
            const prev = root.style.scrollBehavior;
            root.style.scrollBehavior = 'auto';
            target.scrollIntoView();
            root.style.scrollBehavior = prev;
        }
    }
}

// Create a property card element
function createPropertyCard(property) {
    const card = document.createElement('div');
    card.className = 'property-card';

    const typeColor = typeColors[property.type] || typeColors.default;
    const typeName = typeNames[property.type] || property.type;

    // Use appropriate image
    const imageStyle = `background-image: url('${property.imageUrl}'); background-size: cover; background-position: center;`;

    const isPastProject = property.section === 'PAST PROJECTS';
    const sectionLabel = isPastProject ? 'PAST PROJECT' : property.section;

    // Determine the detail-page link
    // - Eagle Mountain (shared OM) → eagle-mountain.html summary page
    // - Other properties with an OM → listing.html?address=...
    const EAGLE_MTN_OM = 'propid=169603-1';
    const isEagleMtn = property.hasOM && property.omLink && property.omLink.includes(EAGLE_MTN_OM);
    const hasUniqueDetail = property.hasOM && property.omLink && !isEagleMtn;
    const hasDetailPage = isEagleMtn || hasUniqueDetail;
    const detailHref = isEagleMtn ? 'eagle-mountain.html' : (hasUniqueDetail ? `listing.html?address=${encodeURIComponent(property.address)}` : null);

    // Closed deals the data tags as sold or leased get a rubber stamp instead of the corner label.
    // Untagged past projects keep their "PAST PROJECT" label: we never guess which way a deal went.
    const stampKind = isPastProject ? dealKind(property.status) : '';
    const imageContent = `
        <div class="property-type">${typeName}</div>
        ${stampKind ? `<div class="deal-stamp deal-stamp-${stampKind.toLowerCase()}" aria-hidden="true">${stampKind}</div><span class="tuc-sr-only">${stampKind}</span>`
            : property.status ? `<div class="property-status">${displayStatusLabel(property.status)}</div>` : `<div class="property-section">${sectionLabel}</div>`}
    `;

    card.innerHTML = `
        ${hasDetailPage
            ? `<a href="${detailHref}" class="property-image property-image-link" style="${imageStyle}">${imageContent}</a>`
            : `<div class="property-image" style="${imageStyle}">${imageContent}</div>`
        }
        <div class="property-content">
            <h3 class="property-address">${property.address}${property.lot ? ` <span class="property-lot">Lot ${property.lot}</span>` : ''}</h3>

            ${!isPastProject ? `
            <div class="property-details">
                <div class="detail-item">
                    <span class="detail-label">Price</span>
                    <span class="detail-value">${property.priceFormatted}</span>
                </div>
                ${property.acresFormatted ? `
                <div class="detail-item">
                    <span class="detail-label">${property.acresLabel}</span>
                    <span class="detail-value">${property.acresFormatted}</span>
                </div>
                ` : ''}
            </div>
            ` : property.acresFormatted ? `
            <div class="property-details">
                <div class="detail-item">
                    <span class="detail-label">${property.acresLabel}</span>
                    <span class="detail-value">${property.acresFormatted}</span>
                </div>
            </div>
            ` : ''}

            <div class="property-actions">
                ${property.hasOM ? `
                <a href="${property.omLink}" class="btn btn-primary" target="_blank" rel="noopener noreferrer">
                    <i class="fas fa-file-pdf"></i> View OM
                </a>
                ` : ''}

                ${!isPastProject && property.hasCrexi ? `
                <a href="${property.crexiLink}" class="btn btn-secondary" target="_blank" rel="noopener noreferrer">
                    <i class="fas fa-external-link-alt"></i> Crexi Listing
                </a>
                ` : ''}

                ${!isPastProject && !property.hasCrexi && property.hasWfrmls ? `
                <a href="${property.wfrmlsLink}" class="btn btn-secondary" target="_blank" rel="noopener noreferrer">
                    <i class="fas fa-external-link-alt"></i> MLS Listing
                </a>
                ` : ''}
            </div>
        </div>
    `;

    // Also make the whole card (except buttons) clickable for convenience,
    // and keyboard-operable (Enter/Space) since it's not a native link.
    if (hasDetailPage) {
        card.classList.add('card-clickable');
        card.setAttribute('role', 'link');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', `View details for ${property.address}`);
        card.addEventListener('click', function(e) {
            if (e.target.closest('a, button')) return;
            window.location.href = detailHref;
        });
        card.addEventListener('keydown', function(e) {
            if (e.target !== card) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                window.location.href = detailHref;
            }
        });
    }

    return card;
}

// Helper function to darken a color
function darkenColor(color, percent) {
    const num = parseInt(color.replace("#", ""), 16);
    const amt = Math.round(2.55 * percent);
    const R = (num >> 16) - amt;
    const G = (num >> 8 & 0x00FF) - amt;
    const B = (num & 0x0000FF) - amt;
    
    return "#" + (
        0x1000000 +
        (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
        (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
        (B < 255 ? B < 1 ? 0 : B : 255)
    ).toString(16).slice(1);
}

// Render the Recently Pending section
function renderPendingSection() {
    const pendingGrid = document.getElementById('pendingGrid');
    const noPending = document.getElementById('noPending');
    if (!pendingGrid) return;

    const pending = allProperties.filter(p =>
        p.section !== 'PAST PROJECTS' && isPendingStatus(p.status)
    );

    pendingGrid.innerHTML = '';
    if (pending.length === 0) {
        pendingGrid.style.display = 'none';
        if (noPending) noPending.style.display = 'block';
        return;
    }

    pendingGrid.style.display = 'grid';
    if (noPending) noPending.style.display = 'none';

    pending.forEach(property => {
        const card = createPropertyCard(property);
        card.classList.add('pending-card');
        pendingGrid.appendChild(card);
    });
}

// Filter and render properties
function filterAndRenderProperties() {
    filterProperties();
    renderProperties();
}


// Export data to JSON (for spreadsheet integration)
function exportPropertiesToJSON() {
    const dataStr = JSON.stringify(allProperties, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    
    const exportFileDefaultName = 'team-utah-commercial-properties.json';
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
}

// Sample data fallback
function getSampleProperties() {
    return [];
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', init);