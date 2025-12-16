#!/usr/bin/env python3
"""
Train Random Forest Classifier for Data Void Detection
Version 8: Updated 3-category classification
"""

import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.metrics import classification_report, confusion_matrix, accuracy_score
from sklearn.preprocessing import StandardScaler
import joblib
import matplotlib.pyplot as plt
import seaborn as sns
from datetime import datetime

# Configuration
INPUT_FILE = "/Users/irvan/Desktop/DataVoid/Dataset/v8.csv"
MODEL_OUTPUT = "/Users/irvan/Desktop/DataVoid/algorithm/random_forest_v8.joblib"
SCALER_OUTPUT = "/Users/irvan/Desktop/DataVoid/algorithm/scaler_v8.joblib"
RESULTS_FILE = "/Users/irvan/Desktop/DataVoid/algorithm/training_results_v8.txt"

def log_results(message, file=RESULTS_FILE):
    """Log results to file and console"""
    print(message)
    with open(file, 'a') as f:
        f.write(message + "\n")

def map_target_categories(target):
    """
    Map 4 categories to 3:
    - Well Covered + Mild → Category 1: Information can be trusted
    - Moderate → Category 2: Verification of info recommended
    - Severe → Category 3: Information cannot be trusted
    """
    target_lower = target.lower()
    
    if 'well' in target_lower or 'covered' in target_lower or 'mild' in target_lower:
        return "Category 1: Information can be trusted"
    elif 'moderate' in target_lower:
        return "Category 2: Verification of info recommended"
    elif 'severe' in target_lower:
        return "Category 3: Information cannot be trusted"
    else:
        # Default to category 2 if unsure
        return "Category 2: Verification of info recommended"

def calculate_date_range_days(oldest, newest):
    """Calculate days between oldest and newest results"""
    try:
        if pd.isna(oldest) or pd.isna(newest):
            return 0
        
        from datetime import datetime
        oldest_date = pd.to_datetime(oldest)
        newest_date = pd.to_datetime(newest)
        days = (newest_date - oldest_date).days
        return max(0, days)  # Ensure non-negative
    except:
        return 0

def prepare_data(df):
    """Prepare features and target for training"""
    
    # Map target categories
    df['Target_Category'] = df['Target'].apply(map_target_categories)
    
    # Calculate date range feature
    df['date_range_days'] = df.apply(
        lambda row: calculate_date_range_days(row['oldest_result'], row['newest_result']),
        axis=1
    )
    
    # Select feature columns
    feature_columns = [
        'credibility_gap',
        'source_quality',
        'mean_diversity',
        'total_results',
        'has_authoritative_sources',
        'has_relevant_results',
        'has_low_quality_sources',
        'date_range_days'
    ]
    
    # Handle missing values
    df[feature_columns] = df[feature_columns].fillna(0)
    
    # Prepare features (X) and target (y)
    X = df[feature_columns].copy()
    y = df['Target_Category'].copy()
    
    # Log transform for total_results (to handle large values)
    X['total_results_log'] = np.log1p(X['total_results'])
    X = X.drop('total_results', axis=1)
    
    return X, y, feature_columns

def train_model(X, y):
    """Train Random Forest classifier"""
    
    # Split data
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    
    # Scale features
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)
    
    # Train Random Forest
    rf = RandomForestClassifier(
        n_estimators=200,
        max_depth=15,
        min_samples_split=5,
        min_samples_leaf=2,
        random_state=42,
        class_weight='balanced',
        n_jobs=-1
    )
    
    rf.fit(X_train_scaled, y_train)
    
    # Predictions
    y_pred = rf.predict(X_test_scaled)
    
    # Cross-validation score
    cv_scores = cross_val_score(rf, X_train_scaled, y_train, cv=5)
    
    return rf, scaler, X_train_scaled, X_test_scaled, y_train, y_test, y_pred, cv_scores

def plot_confusion_matrix(y_test, y_pred, categories, filename):
    """Plot and save confusion matrix"""
    cm = confusion_matrix(y_test, y_pred, labels=categories)
    
    plt.figure(figsize=(12, 8))
    sns.heatmap(cm, annot=True, fmt='d', cmap='Blues', 
                xticklabels=categories, yticklabels=categories)
    plt.title('Confusion Matrix - Data Void Classification', fontsize=14, fontweight='bold')
    plt.ylabel('True Label', fontsize=12)
    plt.xlabel('Predicted Label', fontsize=12)
    plt.xticks(rotation=45, ha='right')
    plt.yticks(rotation=0)
    plt.tight_layout()
    plt.savefig(filename, dpi=300, bbox_inches='tight')
    plt.close()
    
    return cm

def plot_feature_importance(rf, feature_names, filename):
    """Plot and save feature importance"""
    importances = rf.feature_importances_
    indices = np.argsort(importances)[::-1]
    
    plt.figure(figsize=(12, 8))
    plt.title('Feature Importance - Random Forest', fontsize=14, fontweight='bold')
    plt.bar(range(len(importances)), importances[indices])
    plt.xticks(range(len(importances)), 
               [feature_names[i] for i in indices], 
               rotation=45, ha='right')
    plt.ylabel('Importance Score', fontsize=12)
    plt.xlabel('Features', fontsize=12)
    plt.tight_layout()
    plt.savefig(filename, dpi=300, bbox_inches='tight')
    plt.close()
    
    return importances, indices

def main():
    """Main training pipeline"""
    
    # Clear results file
    with open(RESULTS_FILE, 'w') as f:
        f.write("")
    
    log_results("="*80)
    log_results("RANDOM FOREST CLASSIFIER TRAINING - VERSION 8")
    log_results("="*80)
    log_results(f"Timestamp: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    log_results(f"Input Dataset: {INPUT_FILE}")
    log_results("")
    
    # Load data
    log_results("Loading dataset...")
    df = pd.read_csv(INPUT_FILE)
    log_results(f"✓ Loaded {len(df)} samples")
    log_results(f"✓ Original columns: {list(df.columns)}")
    log_results("")
    
    # Prepare data
    log_results("Preparing data and mapping categories...")
    X, y, feature_columns = prepare_data(df)
    
    log_results(f"✓ Feature columns: {list(X.columns)}")
    log_results(f"✓ Features shape: {X.shape}")
    log_results("")
    
    # Display category mapping
    log_results("Category Mapping:")
    log_results("  Well Covered + Mild → Category 1: Information can be trusted")
    log_results("  Moderate → Category 2: Verification of info recommended")
    log_results("  Severe → Category 3: Information cannot be trusted")
    log_results("")
    
    # Category distribution
    log_results("Target Distribution:")
    category_counts = y.value_counts()
    for cat, count in category_counts.items():
        log_results(f"  {cat}: {count} ({count/len(y)*100:.1f}%)")
    log_results("")
    
    # Train model
    log_results("Training Random Forest classifier...")
    rf, scaler, X_train_scaled, X_test_scaled, y_train, y_test, y_pred, cv_scores = train_model(X, y)
    log_results("✓ Training complete")
    log_results("")
    
    # Model parameters
    log_results("Model Parameters:")
    log_results(f"  n_estimators: 200")
    log_results(f"  max_depth: 15")
    log_results(f"  min_samples_split: 5")
    log_results(f"  min_samples_leaf: 2")
    log_results(f"  class_weight: balanced")
    log_results("")
    
    # Cross-validation results
    log_results("Cross-Validation Results (5-fold):")
    log_results(f"  CV Scores: {[f'{score:.4f}' for score in cv_scores]}")
    log_results(f"  Mean CV Score: {cv_scores.mean():.4f} (+/- {cv_scores.std() * 2:.4f})")
    log_results("")
    
    # Test set performance
    accuracy = accuracy_score(y_test, y_pred)
    log_results("="*80)
    log_results("TEST SET PERFORMANCE")
    log_results("="*80)
    log_results(f"Overall Accuracy: {accuracy:.4f} ({accuracy*100:.2f}%)")
    log_results("")
    
    # Classification report
    log_results("Classification Report:")
    log_results("")
    categories = sorted(y.unique())
    report = classification_report(y_test, y_pred, target_names=categories)
    log_results(report)
    
    # Confusion matrix
    log_results("="*80)
    log_results("CONFUSION MATRIX")
    log_results("="*80)
    cm = confusion_matrix(y_test, y_pred, labels=categories)
    
    # Format confusion matrix
    log_results(f"\n{'True \\ Pred':<50} " + " ".join([f"{cat[:20]:>20}" for cat in categories]))
    log_results("-" * (50 + 22 * len(categories)))
    for i, true_cat in enumerate(categories):
        row_str = f"{true_cat:<50} " + " ".join([f"{cm[i][j]:>20}" for j in range(len(categories))])
        log_results(row_str)
    log_results("")
    
    # Feature importance
    log_results("="*80)
    log_results("FEATURE IMPORTANCE")
    log_results("="*80)
    importances = rf.feature_importances_
    indices = np.argsort(importances)[::-1]
    
    for i, idx in enumerate(indices):
        log_results(f"{i+1}. {list(X.columns)[idx]:<35} {importances[idx]:.4f}")
    log_results("")
    
    # Save visualizations
    log_results("Generating visualizations...")
    cm_file = "/Users/irvan/Desktop/DataVoid/algorithm/confusion_matrix_v8.png"
    fi_file = "/Users/irvan/Desktop/DataVoid/algorithm/feature_importance_v8.png"
    
    plot_confusion_matrix(y_test, y_pred, categories, cm_file)
    log_results(f"✓ Confusion matrix saved to: {cm_file}")
    
    plot_feature_importance(rf, list(X.columns), fi_file)
    log_results(f"✓ Feature importance saved to: {fi_file}")
    log_results("")
    
    # Save model and scaler
    log_results("Saving model and scaler...")
    joblib.dump(rf, MODEL_OUTPUT)
    joblib.dump(scaler, SCALER_OUTPUT)
    log_results(f"✓ Model saved to: {MODEL_OUTPUT}")
    log_results(f"✓ Scaler saved to: {SCALER_OUTPUT}")
    log_results("")
    
    # Summary
    log_results("="*80)
    log_results("TRAINING SUMMARY")
    log_results("="*80)
    log_results(f"Total Samples: {len(df)}")
    log_results(f"Training Samples: {len(X_train_scaled)}")
    log_results(f"Test Samples: {len(X_test_scaled)}")
    log_results(f"Number of Features: {X.shape[1]}")
    log_results(f"Number of Classes: {len(categories)}")
    log_results(f"Test Accuracy: {accuracy:.4f} ({accuracy*100:.2f}%)")
    log_results(f"Mean CV Score: {cv_scores.mean():.4f}")
    log_results("")
    log_results("Model Files:")
    log_results(f"  - {MODEL_OUTPUT}")
    log_results(f"  - {SCALER_OUTPUT}")
    log_results("")
    log_results("Visualization Files:")
    log_results(f"  - {cm_file}")
    log_results(f"  - {fi_file}")
    log_results("")
    log_results("Results saved to:")
    log_results(f"  - {RESULTS_FILE}")
    log_results("="*80)
    log_results("✓ Training complete!")
    log_results("="*80)

if __name__ == "__main__":
    main()

