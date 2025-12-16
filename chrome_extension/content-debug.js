// DataVoid Detector - DEBUG VERSION with console logging
// Replace content.js with this to debug

console.log('🔍 DataVoid Detector: DEBUG MODE ENABLED');

// Configuration
const API_URL = 'http://localhost:5002/classify';
const CATEGORIES = {
  'Well Covered': { color: '#4CAF50', label: 'Well Covered', emoji: '✅' },
  'Mild': { color: '#FFC107', label: 'Mild Data Void', emoji: '⚠️' },
  'Moderate': { color: '#FF9800', label: 'Moderate Data Void', emoji: '⚠️' },
  'Severe': { color: '#F44336', label: 'Severe Data Void', emoji: '🚨' }
};

// Extract the search query from Google
function getSearchQuery() {
  const urlParams = new URLSearchParams(window.location.search);
  const query = urlParams.get('q') || '';
  console.log('📝 Query extracted:', query);
  return query;
}

// Extract SERP data from the Google results page
function extractSERPData() {
  console.log('🔍 Extracting SERP data...');
  
  const results = [];
  
  // Get organic search results - try multiple selectors
  const searchResults = document.querySelectorAll('div.g, div[data-hveid]');
  console.log(`Found ${searchResults.length} search result elements`);
  
  searchResults.forEach((result, index) => {
    if (index >= 10) return; // Only top 10
    
    const linkElement = result.querySelector('a');
    const titleElement = result.querySelector('h3');
    
    if (linkElement && titleElement) {
      try {
        const url = linkElement.href;
        const domain = new URL(url).hostname;
        
        results.push({
          position: index + 1,
          url: url,
          domain: domain,
          title: titleElement.textContent
        });
        
        console.log(`  Result ${index + 1}: ${domain}`);
      } catch (e) {
        console.log(`  Result ${index + 1}: Error parsing URL`, e);
      }
    }
  });

  // Get result count
  const resultStats = document.querySelector('#result-stats');
  let totalResults = 0;
  
  if (resultStats) {
    const match = resultStats.textContent.match(/[\d,]+/);
    if (match) {
      totalResults = parseInt(match[0].replace(/,/g, ''));
      console.log(`📊 Total results: ${totalResults.toLocaleString()}`);
    }
  } else {
    console.log('⚠️ Could not find result stats');
  }

  console.log(`✅ Extracted ${results.length} results`);
  return {
    results: results,
    totalResults: totalResults
  };
}

// Get credibility score for a domain
function getDomainCredibility(domain) {
  domain = domain.toLowerCase();
  
  // High credibility domains
  const highCredibility = [
    '.gov', '.edu', 'wikipedia.org', 'britannica.com',
    'nytimes.com', 'washingtonpost.com', 'reuters.com', 'apnews.com',
    'bbc.com', 'theguardian.com', 'cnn.com', 'npr.org',
    'nature.com', 'sciencedirect.com', 'pubmed', 'nih.gov', 'cdc.gov',
    'who.int', 'scholar.google'
  ];
  
  for (const trusted of highCredibility) {
    if (domain.includes(trusted)) {
      console.log(`  ✅ ${domain} → HIGH credibility (0.9)`);
      return 0.9;
    }
  }
  
  // Low credibility indicators
  const lowCredibility = [
    'blogspot.com', 'wordpress.com', 'medium.com',
    'reddit.com', 'quora.com', 'facebook.com', 'twitter.com',
    'tiktok.com', 'instagram.com'
  ];
  
  for (const untrusted of lowCredibility) {
    if (domain.includes(untrusted)) {
      console.log(`  ⚠️ ${domain} → LOW credibility (0.2)`);
      return 0.2;
    }
  }
  
  console.log(`  ➖ ${domain} → MEDIUM credibility (0.5)`);
  return 0.5; // Default medium credibility
}

// Check if domain is a news source
function isNewsSource(domain) {
  const newsSources = [
    'nytimes', 'washingtonpost', 'reuters', 'apnews', 'bbc',
    'guardian', 'cnn', 'npr', 'wsj', 'usatoday', 'forbes',
    'bloomberg', 'time.com', 'newsweek', 'politico'
  ];
  
  return newsSources.some(news => domain.includes(news));
}

// Calculate SEVP components from SERP data
function calculateSEVPComponents(serpData) {
  const { results, totalResults } = serpData;
  
  console.log('\n📊 Calculating SEVP Components...');
  console.log('═══════════════════════════════════');
  
  // 1. Result Scarcity
  let resultCountScore = 0;
  if (totalResults === 0) resultCountScore = 0;
  else if (totalResults < 100) resultCountScore = 0.1;
  else if (totalResults < 1000) resultCountScore = 0.3;
  else if (totalResults < 10000) resultCountScore = 0.5;
  else if (totalResults < 100000) resultCountScore = 0.7;
  else if (totalResults < 1000000) resultCountScore = 0.85;
  else resultCountScore = 1.0;
  
  const resultScarcity = (1 - resultCountScore) * 100;
  console.log(`1️⃣ Result Scarcity: ${Math.round(resultScarcity)}`);
  console.log(`   Total results: ${totalResults.toLocaleString()}`);
  console.log(`   Score interpretation: ${resultScarcity < 20 ? 'Abundant' : resultScarcity < 50 ? 'Moderate' : 'Scarce'}`);

  // 2. Credibility Gap
  console.log('\n2️⃣ Analyzing Credibility:');
  const credibilityScores = results.map(r => getDomainCredibility(r.domain));
  const avgCredibility = credibilityScores.length > 0 
    ? credibilityScores.reduce((a, b) => a + b, 0) / credibilityScores.length 
    : 0.5;
  const credibilityGap = (1 - avgCredibility) * 100;
  console.log(`   Average credibility: ${avgCredibility.toFixed(2)}`);
  console.log(`   Credibility Gap: ${Math.round(credibilityGap)}`);

  // 3. Source Quality
  console.log('\n3️⃣ Source Quality:');
  const lowQualityCount = results.filter(r => getDomainCredibility(r.domain) <= 0.3).length;
  const sourceQuality = (lowQualityCount / Math.max(results.length, 1)) * 100;
  console.log(`   Low quality sources: ${lowQualityCount}/${results.length}`);
  console.log(`   Source Quality score: ${Math.round(sourceQuality)}`);

  // 4. Authority Absence
  console.log('\n4️⃣ Authority Check:');
  const hasWikipedia = results.some(r => r.domain.includes('wikipedia.org'));
  const hasAcademic = results.some(r => r.domain.endsWith('.edu') || r.domain.includes('scholar'));
  const hasNews = results.some(r => isNewsSource(r.domain));
  const hasGovernment = results.some(r => r.domain.endsWith('.gov'));
  
  console.log(`   Wikipedia: ${hasWikipedia ? '✅' : '❌'}`);
  console.log(`   Academic: ${hasAcademic ? '✅' : '❌'}`);
  console.log(`   News: ${hasNews ? '✅' : '❌'}`);
  console.log(`   Government: ${hasGovernment ? '✅' : '❌'}`);
  
  let authorityAbsence = 0;
  if (!hasWikipedia) authorityAbsence += 30;
  if (!hasAcademic) authorityAbsence += 25;
  if (!hasNews) authorityAbsence += 25;
  if (!hasGovernment) authorityAbsence += 20;
  
  console.log(`   Authority Absence: ${authorityAbsence}`);

  const components = {
    result_scarcity: Math.round(resultScarcity),
    credibility_gap: Math.round(credibilityGap),
    source_quality: Math.round(sourceQuality),
    authority_absence: Math.round(authorityAbsence)
  };

  console.log('\n📋 Final SEVP Components:');
  console.log('═══════════════════════════════════');
  console.log(`   Result Scarcity:    ${components.result_scarcity}`);
  console.log(`   Credibility Gap:    ${components.credibility_gap}`);
  console.log(`   Source Quality:     ${components.source_quality}`);
  console.log(`   Authority Absence:  ${components.authority_absence}`);
  console.log('═══════════════════════════════════\n');

  return components;
}

// Analyze the search results using SEVP components
async function analyzeSERP() {
  const query = getSearchQuery();
  if (!query) {
    console.log('❌ No query found');
    return null;
  }

  console.log('\n🔍 Starting Analysis');
  console.log('═══════════════════════════════════');
  console.log(`Query: "${query}"`);
  console.log('═══════════════════════════════════\n');

  try {
    // Get SERP data from the page
    const serpData = extractSERPData();
    
    if (serpData.results.length === 0) {
      console.log('⚠️ No results found on page! Make sure you\'re on a search results page.');
      return null;
    }
    
    // Calculate SEVP components
    const components = calculateSEVPComponents(serpData);
    
    // Send to local API for classification
    console.log('📡 Sending to API...');
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: query,
        ...components
      })
    });

    if (!response.ok) {
      throw new Error(`API returned ${response.status}`);
    }

    const result = await response.json();
    console.log('\n✅ API Response:');
    console.log('═══════════════════════════════════');
    console.log(`Category: ${result.category}`);
    console.log(`Confidence: ${(result.confidence * 100).toFixed(1)}%`);
    console.log('Probabilities:');
    Object.entries(result.probabilities).forEach(([cat, prob]) => {
      console.log(`  ${cat}: ${(prob * 100).toFixed(1)}%`);
    });
    console.log('═══════════════════════════════════\n');
    
    result.components = components;
    result.query = query;
    
    return result;
  } catch (error) {
    console.error('❌ Error analyzing SERP:', error);
    console.log('💡 Make sure API server is running: python3 api_server.py');
    return null;
  }
}

// Create and inject the indicator UI
function createIndicator(result) {
  console.log('🎨 Creating indicator UI...');
  
  // Remove existing indicator
  const existing = document.getElementById('datavoid-indicator');
  if (existing) {
    existing.remove();
  }

  const category = result.category;
  const config = CATEGORIES[category] || CATEGORIES['Mild'];
  
  // Create indicator container
  const indicator = document.createElement('div');
  indicator.id = 'datavoid-indicator';
  indicator.className = 'datavoid-indicator';
  
  // Create indicator content
  indicator.innerHTML = `
    <div class="datavoid-badge" style="background-color: ${config.color};">
      <span class="datavoid-emoji">${config.emoji}</span>
      <span class="datavoid-label">${config.label}</span>
      <span class="datavoid-confidence">${Math.round(result.confidence * 100)}%</span>
    </div>
    <div class="datavoid-details">
      <div class="datavoid-query">"${result.query || getSearchQuery()}"</div>
      ${result.components ? `
        <div class="datavoid-components">
          <div class="component">
            <span class="component-label">Result Scarcity:</span>
            <span class="component-value">${result.components.result_scarcity}</span>
          </div>
          <div class="component">
            <span class="component-label">Credibility Gap:</span>
            <span class="component-value">${result.components.credibility_gap}</span>
          </div>
          <div class="component">
            <span class="component-label">Source Quality:</span>
            <span class="component-value">${result.components.source_quality}</span>
          </div>
          <div class="component">
            <span class="component-label">Authority Absence:</span>
            <span class="component-value">${result.components.authority_absence}</span>
          </div>
        </div>
      ` : ''}
      <div style="font-size: 11px; color: #999; margin-top: 8px;">
        🐛 Debug mode active - Check console (F12) for details
      </div>
    </div>
  `;
  
  // Insert at the top of the search results
  const searchContainer = document.querySelector('#search') || document.querySelector('#main') || document.querySelector('#rcnt');
  if (searchContainer) {
    searchContainer.insertBefore(indicator, searchContainer.firstChild);
    console.log('✅ Indicator inserted into page');
  } else {
    console.log('❌ Could not find search container to insert indicator');
  }
  
  // Also change the background color of the search bar
  const searchBox = document.querySelector('input[name="q"]');
  if (searchBox) {
    searchBox.style.borderLeft = `5px solid ${config.color}`;
    console.log('✅ Search box colored');
  }
}

// Main execution
async function init() {
  const query = getSearchQuery();
  if (!query) {
    console.log('⏭️  No query parameter - not a search page');
    return;
  }
  
  console.log('\n\n🚀 DataVoid Detector: Initializing...\n');
  
  // Wait a bit for page to fully load
  await new Promise(resolve => setTimeout(resolve, 500));
  
  const result = await analyzeSERP();
  
  if (result) {
    createIndicator(result);
    
    // Store in chrome storage for popup
    if (chrome.storage) {
      chrome.storage.local.set({
        lastAnalysis: {
          query: query,
          result: result,
          timestamp: Date.now()
        }
      });
      console.log('💾 Saved to storage');
    }
    
    console.log('\n✅ Analysis complete!\n\n');
  } else {
    console.log('\n❌ Analysis failed - check errors above\n\n');
  }
}

// Run on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

console.log('👂 Listening for URL changes...');

// Re-run on search updates (for instant search)
let lastQuery = getSearchQuery();
setInterval(() => {
  const currentQuery = getSearchQuery();
  if (currentQuery && currentQuery !== lastQuery) {
    console.log('\n🔄 Query changed - re-analyzing...\n');
    lastQuery = currentQuery;
    init();
  }
}, 1000);

