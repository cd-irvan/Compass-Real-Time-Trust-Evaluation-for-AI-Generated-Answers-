# Real-Time Trust Detection for AI-Generated Answers

A machine learning system for detecting the trustworthiness of AI-generated answers in real-time, deployed as a Chrome browser extension.

## Project Overview

This project implements a binary classification system that evaluates search engine results to determine whether AI-generated content is "Well Documented" or "Needs Verification".

### Key Features

- **Real-time detection**: Evaluates trust in ~1ms per query (client-side)
- **Binary classification**: "Well Documented" vs "Needs Verification"
- **Chrome extension deployment**: Seamless integration with browsing
- **Interpretable model**: Logistic Regression with transparent feature weights

## Model Performance

| Metric | Value |
|--------|-------|
| Test Accuracy | 76.19% |
| Test ROC-AUC | 77.40% |
| Cross-validation Accuracy | 79.59% ± 4.8% |

## Directory Structure

```
real_time_trust_detection_for_ai_generated_answers/
├── dataset/
│   └── data_void_training_v6.csv         # Final training dataset (209 samples)
├── model/
│   ├── logistic_regression_binary.pkl    # Trained model (Python)
│   ├── logistic_regression_binary.json   # Model parameters (JSON)
│   ├── logistic_regression_binary.js     # JavaScript implementation
│   ├── scaler_binary.pkl                 # Feature scaler
│   └── MODEL_REPORT.md                   # Model comparison report
├── training_scripts/
│   ├── train_logistic_regression_binary.py  # Final model training
│   ├── reengineer_dataset.py             # Dataset preprocessing
│   ├── add_ai_features.py                # AI feature engineering
│   └── train_classifier_v8.py            # Multi-class classifier
├── methodology/
│   └── Methodology_Classifier_Development.md  # Full methodology
├── evaluation/
│   ├── hallucination_evaluation.py       # Hallucination detection
│   ├── hallucination_new_query.py        # Query evaluation
│   ├── hallucination_comparison_plot.py  # Comparison visualization
│   └── hallucination_evaluation_summary.md
├── visualizations/
│   ├── logistic_regression_visualization.png
│   ├── logistic_regression_detailed.png
│   ├── confusion_matrix_v8.png
│   ├── feature_importance_v8.png
│   └── hallucination_*.png               # Evaluation visualizations
├── chrome_extension/
│   ├── manifest.json                     # Extension manifest
│   ├── logistic_regression_binary.js     # Deployed model
│   ├── trust-predictor.js                # Prediction logic
│   ├── chatgpt-content.js                # ChatGPT integration
│   ├── popup.html/js                     # Extension popup
│   └── ...                               # Other extension files
└── README.md
```

## Features Used (9 predictive features)

| Feature | Type | Description |
|---------|------|-------------|
| `credibility_gap` | Continuous | Discrepancy between top-ranked and overall source credibility |
| `source_quality` | Continuous | Percentage of low-quality sources |
| `mean_diversity` | Continuous | Average diversity score across sources |
| `total_results` | Continuous | Total search results returned |
| `oldest_result` | Continuous | Age of oldest result |
| `newest_result` | Continuous | Age of newest result |
| `has_authoritative_sources` | Binary | Presence of authoritative sources |
| `has_relevant_results` | Binary | Presence of relevant results |
| `has_low_quality_sources` | Binary | Presence of low-quality sources |

## Model Coefficients (Feature Importance)

| Rank | Feature | Coefficient | Impact |
|------|---------|-------------|--------|
| 1 | has_authoritative_sources | -0.6750 | Strong trust signal |
| 2 | has_low_quality_sources | +0.5237 | Strong risk signal |
| 3 | has_relevant_results | -0.5195 | Strong trust signal |
| 4 | source_quality | +0.2422 | Moderate risk signal |
| 5 | total_results | +0.0878 | Weak signal |

## How to Use

### Training the Model

```bash
cd training_scripts
python train_logistic_regression_binary.py
```

### Installing the Chrome Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select the `chrome_extension` folder

## Technical Details

- **Model**: Logistic Regression (C=0.1, L2 penalty)
- **Framework**: scikit-learn v1.7.2
- **Validation**: 5-fold stratified cross-validation
- **Split**: 80% training / 20% testing

## Why Logistic Regression?

| Criterion | Logistic Regression | Random Forest |
|-----------|-------------------|---------------|
| Accuracy | 76.19% | 76.19% |
| ROC-AUC | 77.40% | 78.37% |
| Model Size | ~50KB | ~5MB |
| Interpretability | High | Low |
| Inference Speed | <1ms | ~10ms |

Selected Logistic Regression due to:
- Identical accuracy with 100x smaller model
- Transparent, interpretable coefficients
- Faster client-side inference
- Easier deployment and maintenance

## License

Research project - NYUAD Capstone

