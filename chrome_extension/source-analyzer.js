// DataVoid - Source Analyzer Module
// Calculates ML features from ChatGPT's source URLs for trust prediction

const SourceAnalyzer = (function() {
  'use strict';

  // ============================================================================
  // DOMAIN CREDIBILITY DATABASE
  // ============================================================================
  
  // Authoritative/High credibility domains (score: 0.85-0.95)
  const AUTHORITATIVE_DOMAINS = [
    // Government
    '.gov', '.gov.uk', '.gov.au', '.gov.ca', '.gc.ca',
    // Education
    '.edu', '.ac.uk', '.edu.au',
    // Major encyclopedias & references
    'wikipedia.org', 'britannica.com', 'scholarpedia.org',
    // Major news organizations (established, editorial standards)
    'nytimes.com', 'washingtonpost.com', 'reuters.com', 'apnews.com',
    'bbc.com', 'bbc.co.uk', 'theguardian.com', 'economist.com',
    'wsj.com', 'ft.com', 'npr.org', 'pbs.org',
    // Scientific & medical
    'nature.com', 'sciencedirect.com', 'springer.com', 'wiley.com',
    'pubmed.ncbi', 'nih.gov', 'cdc.gov', 'who.int',
    'nejm.org', 'thelancet.com', 'bmj.com', 'mayoclinic.org',
    'webmd.com', 'healthline.com',
    // Tech documentation
    'developer.mozilla.org', 'docs.microsoft.com', 'developer.apple.com',
    'docs.github.com', 'stackoverflow.com'
  ];

  // Medium credibility domains (score: 0.5-0.7)
  const MEDIUM_CREDIBILITY_DOMAINS = [
    // Tech & news aggregators
    'techcrunch.com', 'wired.com', 'theverge.com', 'arstechnica.com',
    'engadget.com', 'cnet.com', 'zdnet.com',
    // Regional/national news
    'usatoday.com', 'latimes.com', 'chicagotribune.com',
    'independent.co.uk', 'dailymail.co.uk', 'telegraph.co.uk',
    // Business
    'bloomberg.com', 'forbes.com', 'businessinsider.com', 'cnbc.com',
    // General reference
    'investopedia.com', 'howstuffworks.com'
  ];

  // Low credibility domains (score: 0.15-0.3)
  const LOW_CREDIBILITY_DOMAINS = [
    // Social media
    'reddit.com', 'quora.com', 'facebook.com', 'twitter.com', 'x.com',
    'tiktok.com', 'instagram.com', 'pinterest.com', 'tumblr.com',
    // User-generated content platforms
    'medium.com', 'substack.com', 'blogspot.com', 'wordpress.com',
    'wix.com', 'weebly.com', 'squarespace.com',
    // Forums & discussion
    'discord.com', '4chan.org', 'boards.4channel.org',
    // Content farms & clickbait
    'buzzfeed.com', 'boredpanda.com', 'diply.com',
    // Known misinformation spreaders
    'infowars.com', 'naturalnews.com', 'breitbart.com'
  ];

  // ============================================================================
  // DOMAIN SCORING FUNCTIONS
  // ============================================================================

  /**
   * Extract domain from URL
   */
  function extractDomain(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.toLowerCase().replace(/^www\./, '');
    } catch (e) {
      return '';
    }
  }

  /**
   * Get credibility score for a domain (0.0 to 1.0)
   */
  function getDomainCredibility(domain) {
    if (!domain) return 0.5;
    domain = domain.toLowerCase();

    // Check authoritative domains
    for (const auth of AUTHORITATIVE_DOMAINS) {
      if (domain.includes(auth) || domain.endsWith(auth)) {
        return 0.9;
      }
    }

    // Check medium credibility domains
    for (const med of MEDIUM_CREDIBILITY_DOMAINS) {
      if (domain.includes(med)) {
        return 0.6;
      }
    }

    // Check low credibility domains
    for (const low of LOW_CREDIBILITY_DOMAINS) {
      if (domain.includes(low)) {
        return 0.2;
      }
    }

    // Default for unknown domains
    return 0.5;
  }

  /**
   * Check if domain is authoritative
   */
  function isAuthoritativeDomain(domain) {
    return getDomainCredibility(domain) >= 0.8;
  }

  /**
   * Check if domain is low quality
   */
  function isLowQualityDomain(domain) {
    return getDomainCredibility(domain) <= 0.3;
  }

  // ============================================================================
  // FEATURE CALCULATION
  // ============================================================================

  /**
   * Calculate all features from a list of URLs
   * @param {string[]} urls - Array of source URLs
   * @returns {Object} Features object for ML model
   */
  function calculateFeatures(urls) {
    if (!urls || urls.length === 0) {
      return getDefaultFeatures();
    }

    // Extract unique domains
    const domains = urls.map(extractDomain).filter(Boolean);
    const uniqueDomains = [...new Set(domains)];

    // Calculate individual credibility scores
    const credibilityScores = domains.map(getDomainCredibility);

    // 1. Credibility Gap: How far from perfect credibility (100 = all low quality, 0 = all authoritative)
    const avgCredibility = credibilityScores.reduce((a, b) => a + b, 0) / credibilityScores.length;
    const credibilityGap = (1 - avgCredibility) * 100;

    // 2. Source Quality: Percentage of low-quality sources (0-100)
    const lowQualityCount = domains.filter(isLowQualityDomain).length;
    const sourceQuality = (lowQualityCount / domains.length) * 100;

    // 3. Mean Diversity: Domain uniqueness (100 = all unique, lower = repeated domains)
    const meanDiversity = domains.length > 0 
      ? (uniqueDomains.length / domains.length) * 100 
      : 0;

    // 4. Total Results: Use URL count (will be log-transformed by model)
    // Note: This is excluded from model input but needed for completeness
    const totalResults = urls.length;

    // 5 & 6. Date extraction (attempt to extract from URLs or set to empty)
    const dateInfo = extractDateInfo(urls);

    // 7. Has Authoritative Sources: Binary (0/1)
    const hasAuthoritativeSources = domains.some(isAuthoritativeDomain) ? 1 : 0;

    // 8. Has Relevant Results: Default to 1 since these are sources ChatGPT chose to cite
    // ChatGPT wouldn't cite irrelevant sources
    const hasRelevantResults = 1;

    // 9. Has Low Quality Sources: Binary (0/1)
    const hasLowQualitySources = domains.some(isLowQualityDomain) ? 1 : 0;

    return {
      credibility_gap: Math.round(credibilityGap * 100) / 100,
      source_quality: Math.round(sourceQuality * 100) / 100,
      mean_diversity: Math.round(meanDiversity * 100) / 100,
      total_results: totalResults,
      oldest_result: dateInfo.oldest,
      newest_result: dateInfo.newest,
      has_authoritative_sources: hasAuthoritativeSources,
      has_relevant_results: hasRelevantResults,
      has_low_quality_sources: hasLowQualitySources,
      // Additional metadata for UI
      _meta: {
        total_urls: urls.length,
        unique_domains: uniqueDomains.length,
        authoritative_count: domains.filter(isAuthoritativeDomain).length,
        low_quality_count: lowQualityCount,
        avg_credibility: Math.round(avgCredibility * 100) / 100,
        domains: uniqueDomains.slice(0, 10) // First 10 for display
      }
    };
  }

  /**
   * Attempt to extract date information from URLs
   * Many URLs contain date patterns like /2024/11/15/ or ?date=2024-11-15
   */
  function extractDateInfo(urls) {
    const dates = [];
    
    // Common date patterns in URLs
    const datePatterns = [
      // /2024/11/15/ format
      /\/(\d{4})\/(\d{1,2})\/(\d{1,2})\//,
      // /2024-11-15/ or /2024_11_15/
      /\/(\d{4})[-_](\d{1,2})[-_](\d{1,2})/,
      // ?date=2024-11-15
      /[?&]date=(\d{4})-(\d{1,2})-(\d{1,2})/,
      // /20241115/ format
      /\/(\d{4})(\d{2})(\d{2})\//
    ];

    for (const url of urls) {
      for (const pattern of datePatterns) {
        const match = url.match(pattern);
        if (match) {
          try {
            const year = parseInt(match[1]);
            const month = parseInt(match[2]) - 1;
            const day = parseInt(match[3]);
            const date = new Date(year, month, day);
            
            // Validate date is reasonable (not in future, not too old)
            if (date <= new Date() && date >= new Date('2000-01-01')) {
              dates.push(date);
            }
          } catch (e) {
            // Invalid date, skip
          }
          break; // Found a date in this URL, move to next URL
        }
      }
    }

    if (dates.length === 0) {
      return { oldest: '', newest: '' };
    }

    // Sort dates
    dates.sort((a, b) => a - b);

    // Format as YYYY-MM-DD
    const formatDate = (d) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    return {
      oldest: formatDate(dates[0]),
      newest: formatDate(dates[dates.length - 1])
    };
  }

  /**
   * Default features when no URLs available
   */
  function getDefaultFeatures() {
    return {
      credibility_gap: 50,
      source_quality: 0,
      mean_diversity: 0,
      total_results: 0,
      oldest_result: '',
      newest_result: '',
      has_authoritative_sources: 0,
      has_relevant_results: 0,
      has_low_quality_sources: 0,
      _meta: {
        total_urls: 0,
        unique_domains: 0,
        authoritative_count: 0,
        low_quality_count: 0,
        avg_credibility: 0.5,
        domains: []
      }
    };
  }

  // ============================================================================
  // DOMAIN ANALYSIS FOR UI
  // ============================================================================

  /**
   * Get detailed domain analysis for UI display
   */
  function analyzeDomains(urls) {
    const analysis = [];
    
    for (const url of urls) {
      const domain = extractDomain(url);
      if (!domain) continue;
      
      const score = getDomainCredibility(domain);
      let tier, label;
      
      if (score >= 0.8) {
        tier = 'authoritative';
        label = 'Authoritative';
      } else if (score >= 0.5) {
        tier = 'medium';
        label = 'Medium';
      } else {
        tier = 'low';
        label = 'Low Quality';
      }
      
      analysis.push({
        url,
        domain,
        score,
        tier,
        label
      });
    }
    
    return analysis;
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    calculateFeatures,
    analyzeDomains,
    extractDomain,
    getDomainCredibility,
    isAuthoritativeDomain,
    isLowQualityDomain,
    getDefaultFeatures
  };

})();

// Export for use in other scripts
if (typeof window !== 'undefined') {
  window.SourceAnalyzer = SourceAnalyzer;
}

console.log('✓ DataVoid Source Analyzer loaded');

