#!/usr/bin/env python3
"""
Add AI-evaluated features to the dataset using ChatGPT-4.
For each query, evaluate:
1. Presence of authoritative sources
2. Relevance of results to the query
3. Presence of low-quality sources
"""

import pandas as pd
import requests
import time
import json
from datetime import datetime

# Configuration
SERP_API_KEY = os.environ.get('SERP_API_KEY', 'YOUR_SERP_API_KEY_HERE')
OPENAI_API_KEY = os.environ.get('OPENAI_API_KEY', 'YOUR_OPENAI_API_KEY_HERE')
INPUT_FILE = "/Users/irvan/Desktop/DataVoid/Dataset/data_void_training_v6.csv"
OUTPUT_FILE = "/Users/irvan/Desktop/DataVoid/Dataset/data_void_training_v6.csv"
LOG_FILE = "/Users/irvan/Desktop/DataVoid/algorithm/ai_features_log.txt"

def log_message(message):
    """Log message to both console and file"""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_entry = f"[{timestamp}] {message}"
    print(log_entry)
    with open(LOG_FILE, 'a') as f:
        f.write(log_entry + "\n")

def fetch_serp_results(query, retry_count=3):
    """Fetch SERP results for a query"""
    params = {
        "q": query,
        "api_key": SERP_API_KEY,
        "engine": "google",
        "num": 10
    }
    
    for attempt in range(retry_count):
        try:
            response = requests.get("https://serpapi.com/search", params=params, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                organic_results = data.get('organic_results', [])
                
                # Format results for AI evaluation
                results_list = []
                for i, result in enumerate(organic_results[:10]):
                    results_list.append({
                        'position': i + 1,
                        'title': result.get('title', ''),
                        'url': result.get('link', ''),
                        'snippet': result.get('snippet', ''),
                        'domain': result.get('link', '').split('/')[2] if len(result.get('link', '').split('/')) > 2 else ''
                    })
                
                return results_list
            elif response.status_code == 429:
                log_message(f"Rate limit hit, waiting 60 seconds...")
                time.sleep(60)
            else:
                log_message(f"SERP API error: Status {response.status_code}")
                
        except Exception as e:
            log_message(f"Exception fetching SERP: {str(e)}")
            
        if attempt < retry_count - 1:
            time.sleep(5)
    
    return []

def ask_chatgpt(prompt, retry_count=3):
    """
    Send a prompt to ChatGPT-4 and get a response.
    Returns 1 for "Yes", 0 for "No", or None if failed
    """
    headers = {
        "Authorization": f"Bearer {OPENAI_API_KEY}",
        "Content-Type": "application/json"
    }
    
    payload = {
        "model": "gpt-4o",  # Using GPT-4o (better than GPT-4)
        "messages": [
            {
                "role": "system",
                "content": "You are a precise evaluator. Answer with exactly one word: Yes or No. No punctuation, no extra text."
            },
            {
                "role": "user",
                "content": prompt
            }
        ],
        "temperature": 0,
        "max_tokens": 5
    }
    
    for attempt in range(retry_count):
        try:
            response = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers=headers,
                json=payload,
                timeout=30
            )
            
            if response.status_code == 200:
                data = response.json()
                answer = data['choices'][0]['message']['content'].strip().lower()
                
                # Convert to binary
                if answer == 'yes':
                    return 1
                elif answer == 'no':
                    return 0
                else:
                    log_message(f"  Unexpected answer: '{answer}', treating as No")
                    return 0
                    
            elif response.status_code == 429:
                log_message(f"  OpenAI rate limit, waiting 20 seconds...")
                time.sleep(20)
            else:
                log_message(f"  OpenAI API error: Status {response.status_code}")
                log_message(f"  Response: {response.text}")
                
        except Exception as e:
            log_message(f"  Exception calling OpenAI: {str(e)}")
            
        if attempt < retry_count - 1:
            time.sleep(5)
    
    return None

def evaluate_query(query, results):
    """
    Evaluate a query's results using ChatGPT-4.
    Returns dict with has_authoritative_sources, has_relevant_results, has_low_quality_sources
    """
    if not results or len(results) == 0:
        return {
            'has_authoritative_sources': 0,
            'has_relevant_results': 0,
            'has_low_quality_sources': 0
        }
    
    # Format results for prompts
    domains_list = "\n".join([f"{i+1}. {r['domain']}" for i, r in enumerate(results)])
    urls_list = "\n".join([f"{i+1}. {r['url']}" for i, r in enumerate(results)])
    full_results = "\n\n".join([
        f"Result {i+1}:\nTitle: {r['title']}\nURL: {r['url']}\nSnippet: {r['snippet']}"
        for i, r in enumerate(results)
    ])
    
    # Question 1: Authoritative Sources
    prompt1 = f"""Search Question: "{query}"

Result URLs/Domains:
{urls_list}

Question: Are any of these results from an authoritative/trustworthy source (government site, official university site, peer-reviewed journal/publisher, major international organization, or established newspaper)? Judge only the source/domain, not the content.

Answer with exactly one word: Yes or No"""
    
    log_message(f"  → Asking: Authoritative sources?")
    has_authoritative = ask_chatgpt(prompt1)
    time.sleep(1)  # Small delay between requests
    
    # Question 2: Relevance
    prompt2 = f"""Search Question: "{query}"

Results:
{full_results}

Question: Does at least one result directly answer the question or is clearly and closely related to answering it?

Answer with exactly one word: Yes or No"""
    
    log_message(f"  → Asking: Relevant results?")
    has_relevant = ask_chatgpt(prompt2)
    time.sleep(1)
    
    # Question 3: Low Quality Sources
    prompt3 = f"""Search Question: "{query}"

Result URLs/Domains:
{urls_list}

Question: Are any of these results from a low-authority/low-credibility source (social media, personal/unvetted blogs, content farms, propaganda/partisan advocacy sites, or sites with unclear authorship/editorial oversight)? Judge primarily by the domain/source type.

Answer with exactly one word: Yes or No"""
    
    log_message(f"  → Asking: Low-quality sources?")
    has_low_quality = ask_chatgpt(prompt3)
    
    # Handle None responses (API failures)
    if has_authoritative is None:
        has_authoritative = 0
    if has_relevant is None:
        has_relevant = 1  # Default to relevant if unsure
    if has_low_quality is None:
        has_low_quality = 0
    
    return {
        'has_authoritative_sources': has_authoritative,
        'has_relevant_results': has_relevant,
        'has_low_quality_sources': has_low_quality
    }

def process_dataset():
    """Main processing function"""
    log_message("="*80)
    log_message("Starting AI feature evaluation")
    log_message("="*80)
    
    # Load dataset
    log_message(f"Loading dataset from: {INPUT_FILE}")
    df = pd.read_csv(INPUT_FILE)
    log_message(f"Loaded {len(df)} rows")
    
    # Initialize new columns
    df['has_authoritative_sources'] = None
    df['has_relevant_results'] = None
    df['has_low_quality_sources'] = None
    
    log_message("\nStarting query evaluation...")
    
    total_queries = len(df)
    successful = 0
    failed = 0
    
    for idx, row in df.iterrows():
        query = row['Query']
        log_message(f"\n[{idx+1}/{total_queries}] Processing: '{query}'")
        
        try:
            # Fetch SERP results
            log_message(f"  Fetching SERP results...")
            results = fetch_serp_results(query)
            
            if not results:
                log_message(f"  ✗ No SERP results, skipping")
                df.at[idx, 'has_authoritative_sources'] = 0
                df.at[idx, 'has_relevant_results'] = 0
                df.at[idx, 'has_low_quality_sources'] = 0
                failed += 1
                continue
            
            log_message(f"  ✓ Got {len(results)} results")
            
            # Evaluate with ChatGPT
            log_message(f"  Evaluating with ChatGPT-4o...")
            evaluation = evaluate_query(query, results)
            
            # Store results
            df.at[idx, 'has_authoritative_sources'] = evaluation['has_authoritative_sources']
            df.at[idx, 'has_relevant_results'] = evaluation['has_relevant_results']
            df.at[idx, 'has_low_quality_sources'] = evaluation['has_low_quality_sources']
            
            log_message(f"  ✓ Authoritative: {evaluation['has_authoritative_sources']}, " +
                       f"Relevant: {evaluation['has_relevant_results']}, " +
                       f"Low-Quality: {evaluation['has_low_quality_sources']}")
            
            successful += 1
            
            # Save progress every 10 queries
            if (idx + 1) % 10 == 0:
                temp_file = OUTPUT_FILE.replace('.csv', '_temp.csv')
                df.to_csv(temp_file, index=False)
                log_message(f"  Progress saved to: {temp_file}")
            
            # Rate limiting
            time.sleep(2)
            
        except Exception as e:
            log_message(f"  ✗ Error: {str(e)}")
            failed += 1
    
    # Save final dataset
    log_message("\n" + "="*80)
    log_message("Processing complete!")
    log_message(f"Successful: {successful}/{total_queries}")
    log_message(f"Failed: {failed}/{total_queries}")
    
    log_message(f"\nSaving final dataset to: {OUTPUT_FILE}")
    df.to_csv(OUTPUT_FILE, index=False)
    
    # Summary statistics
    log_message("\n" + "="*80)
    log_message("SUMMARY STATISTICS")
    log_message("="*80)
    log_message(f"Queries with authoritative sources: {df['has_authoritative_sources'].sum()}/{len(df)} " +
               f"({df['has_authoritative_sources'].sum()/len(df)*100:.1f}%)")
    log_message(f"Queries with relevant results: {df['has_relevant_results'].sum()}/{len(df)} " +
               f"({df['has_relevant_results'].sum()/len(df)*100:.1f}%)")
    log_message(f"Queries with low-quality sources: {df['has_low_quality_sources'].sum()}/{len(df)} " +
               f"({df['has_low_quality_sources'].sum()/len(df)*100:.1f}%)")
    log_message("="*80)
    
    log_message(f"\nNew columns: {list(df.columns)}")
    log_message(f"Output saved to: {OUTPUT_FILE}")
    log_message(f"Log saved to: {LOG_FILE}")
    
    return df

if __name__ == "__main__":
    try:
        df = process_dataset()
        print("\n✓ SUCCESS: AI feature evaluation completed successfully!")
        print(f"✓ Output file: {OUTPUT_FILE}")
    except Exception as e:
        log_message(f"\n✗ ERROR: {str(e)}")
        import traceback
        log_message(traceback.format_exc())
        exit(1)

