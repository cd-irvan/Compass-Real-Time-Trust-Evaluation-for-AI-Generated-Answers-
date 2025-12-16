#!/usr/bin/env python3
"""
Re-engineer the dataset by:
1. Dropping result_scarcity and authority_absence columns
2. Adding new columns: mean_diversity, total_results, oldest_result, newest_result
3. Fetching fresh SERP data for all queries
"""

import os
import pandas as pd
import requests
import time
from datetime import datetime
from collections import Counter
from urllib.parse import urlparse
import json
import sys

# Configuration
SERP_API_KEY = os.environ.get('SERP_API_KEY', 'YOUR_SERP_API_KEY_HERE')
INPUT_FILE = "/Users/irvan/Desktop/DataVoid/Dataset/v5.csv"
OUTPUT_FILE = "/Users/irvan/Desktop/DataVoid/Dataset/data_void_training_v6.csv"
LOG_FILE = "/Users/irvan/Desktop/DataVoid/algorithm/reengineer_log.txt"

def log_message(message):
    """Log message to both console and file"""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_entry = f"[{timestamp}] {message}"
    print(log_entry)
    with open(LOG_FILE, 'a') as f:
        f.write(log_entry + "\n")

def extract_domain(url):
    """Extract domain from URL"""
    try:
        parsed = urlparse(url)
        domain = parsed.netloc
        # Remove www. prefix
        if domain.startswith('www.'):
            domain = domain[4:]
        return domain
    except:
        return None

def calculate_domain_diversity(organic_results):
    """
    Calculate domain diversity score from top 10 results
    Returns a score between 0-100 where:
    - 100 = all 10 results from different domains (maximum diversity)
    - 0 = all results from same domain (minimum diversity)
    """
    if not organic_results or len(organic_results) == 0:
        return 0.0
    
    # Get top 10 results
    top_10 = organic_results[:10]
    
    # Extract domains
    domains = []
    for result in top_10:
        if 'link' in result:
            domain = extract_domain(result['link'])
            if domain:
                domains.append(domain)
    
    if len(domains) == 0:
        return 0.0
    
    # Count unique domains
    unique_domains = len(set(domains))
    total_domains = len(domains)
    
    # Calculate diversity score (percentage of unique domains)
    diversity_score = (unique_domains / total_domains) * 100
    
    return round(diversity_score, 2)

def extract_date_from_result(result):
    """
    Extract date from a SERP result
    Returns datetime object or None
    """
    # Try to get date from 'date' field
    if 'date' in result and result['date']:
        try:
            # Parse various date formats
            date_str = result['date']
            # Try common formats
            for fmt in ['%Y-%m-%d', '%Y/%m/%d', '%d-%m-%Y', '%d/%m/%Y', '%b %d, %Y', '%B %d, %Y']:
                try:
                    return datetime.strptime(date_str, fmt)
                except:
                    continue
        except:
            pass
    
    # Try to get from snippet or other fields
    # This is a fallback - SERP API may have date in different formats
    return None

def get_oldest_and_newest_dates(organic_results):
    """
    Get oldest and newest dates from top 10 results
    Returns tuple (oldest_date_str, newest_date_str)
    """
    if not organic_results or len(organic_results) == 0:
        return None, None
    
    # Get top 10 results
    top_10 = organic_results[:10]
    
    dates = []
    for result in top_10:
        date_obj = extract_date_from_result(result)
        if date_obj:
            dates.append(date_obj)
    
    if len(dates) == 0:
        return None, None
    
    oldest = min(dates)
    newest = max(dates)
    
    # Format as strings
    oldest_str = oldest.strftime("%Y-%m-%d")
    newest_str = newest.strftime("%Y-%m-%d")
    
    return oldest_str, newest_str

def fetch_serp_data(query, retry_count=3):
    """
    Fetch SERP data for a query using SerpAPI
    Returns dict with: mean_diversity, total_results, oldest_result, newest_result
    """
    params = {
        "q": query,
        "api_key": SERP_API_KEY,
        "engine": "google",
        "num": 10  # Get top 10 results
    }
    
    for attempt in range(retry_count):
        try:
            response = requests.get("https://serpapi.com/search", params=params, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                
                # Extract organic results
                organic_results = data.get('organic_results', [])
                
                # Calculate mean diversity
                mean_diversity = calculate_domain_diversity(organic_results)
                
                # Get total results
                search_info = data.get('search_information', {})
                total_results_str = search_info.get('total_results', '0')
                # Remove commas and convert to int
                try:
                    total_results = int(str(total_results_str).replace(',', ''))
                except:
                    total_results = 0
                
                # Get oldest and newest dates
                oldest_result, newest_result = get_oldest_and_newest_dates(organic_results)
                
                return {
                    'mean_diversity': mean_diversity,
                    'total_results': total_results,
                    'oldest_result': oldest_result,
                    'newest_result': newest_result,
                    'success': True
                }
            elif response.status_code == 429:
                # Rate limit - wait longer
                log_message(f"Rate limit hit for query '{query}', waiting 60 seconds...")
                time.sleep(60)
            else:
                log_message(f"Error fetching SERP data for '{query}': Status {response.status_code}")
                
        except Exception as e:
            log_message(f"Exception fetching SERP data for '{query}': {str(e)}")
            
        # Wait before retry
        if attempt < retry_count - 1:
            time.sleep(5)
    
    # Return default values if all retries failed
    return {
        'mean_diversity': None,
        'total_results': None,
        'oldest_result': None,
        'newest_result': None,
        'success': False
    }

def process_dataset():
    """Main processing function"""
    log_message("="*80)
    log_message("Starting dataset re-engineering process")
    log_message("="*80)
    
    # Load the dataset
    log_message(f"Loading dataset from: {INPUT_FILE}")
    df = pd.read_csv(INPUT_FILE)
    log_message(f"Loaded {len(df)} rows")
    
    # Display current columns
    log_message(f"Current columns: {list(df.columns)}")
    
    # Drop the specified columns
    columns_to_drop = ['result_scarcity', 'authority_absence']
    existing_columns_to_drop = [col for col in columns_to_drop if col in df.columns]
    
    if existing_columns_to_drop:
        log_message(f"Dropping columns: {existing_columns_to_drop}")
        df = df.drop(columns=existing_columns_to_drop)
    else:
        log_message("No columns to drop (already removed)")
    
    # Initialize new columns
    df['mean_diversity'] = None
    df['total_results'] = None
    df['oldest_result'] = None
    df['newest_result'] = None
    
    log_message("\nStarting SERP API queries...")
    log_message("This will take some time. Progress will be saved periodically.")
    
    # Process each query
    total_queries = len(df)
    successful_queries = 0
    failed_queries = 0
    
    for idx, row in df.iterrows():
        query = row['Query']
        log_message(f"\n[{idx+1}/{total_queries}] Processing: '{query}'")
        
        # Fetch SERP data
        serp_data = fetch_serp_data(query)
        
        if serp_data['success']:
            df.at[idx, 'mean_diversity'] = serp_data['mean_diversity']
            df.at[idx, 'total_results'] = serp_data['total_results']
            df.at[idx, 'oldest_result'] = serp_data['oldest_result']
            df.at[idx, 'newest_result'] = serp_data['newest_result']
            successful_queries += 1
            log_message(f"  ✓ Diversity: {serp_data['mean_diversity']}%, Total Results: {serp_data['total_results']}")
        else:
            failed_queries += 1
            log_message(f"  ✗ Failed to fetch data")
        
        # Save progress every 10 queries
        if (idx + 1) % 10 == 0:
            temp_file = OUTPUT_FILE.replace('.csv', '_temp.csv')
            df.to_csv(temp_file, index=False)
            log_message(f"  Progress saved to: {temp_file}")
        
        # Rate limiting - wait between requests
        time.sleep(2)  # 2 seconds between requests to avoid rate limits
    
    # Save final dataset
    log_message("\n" + "="*80)
    log_message("Processing complete!")
    log_message(f"Successful queries: {successful_queries}/{total_queries}")
    log_message(f"Failed queries: {failed_queries}/{total_queries}")
    
    log_message(f"\nSaving final dataset to: {OUTPUT_FILE}")
    df.to_csv(OUTPUT_FILE, index=False)
    
    log_message("\nNew dataset columns:")
    log_message(f"{list(df.columns)}")
    
    log_message("\nSample of new data:")
    log_message(df[['Query', 'mean_diversity', 'total_results', 'oldest_result', 'newest_result']].head(10).to_string())
    
    log_message("\n" + "="*80)
    log_message("Dataset re-engineering complete!")
    log_message(f"Output saved to: {OUTPUT_FILE}")
    log_message(f"Log saved to: {LOG_FILE}")
    log_message("="*80)
    
    return df

if __name__ == "__main__":
    try:
        df = process_dataset()
        print("\n✓ SUCCESS: Dataset re-engineering completed successfully!")
        print(f"✓ Output file: {OUTPUT_FILE}")
    except Exception as e:
        log_message(f"\n✗ ERROR: {str(e)}")
        import traceback
        log_message(traceback.format_exc())
        sys.exit(1)

