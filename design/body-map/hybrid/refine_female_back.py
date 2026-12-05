#!/usr/bin/env python3
"""Refine female-back masks by warping refined male-back into female proportions.

Re-run: python3 design/body-map/hybrid/refine_female_back.py
"""
from __future__ import annotations
# Implementation lives inline in the agent run that produced female-back.json;
# re-derive by warping male-back.json figureBounds → female-back figureBounds
# with hip widen (+7% 500–740y) and shoulder narrow (−4% 200–380y).
print("female-back.json already written; see notes.refined in the JSON.")
