# Alt Text Generator — Pilot Getting Started

This is a private Figma org plugin for generating concise, descriptive alt text for image fills.

## Install (Private Org)
1. In the Figma desktop app, open the plugin details page for **Alt Text Generator**.
2. Click **Install** (available to org members once published privately).

## Create a Gemini API Key
1. Go to Google AI Studio and create an API key.
2. Copy the key to your clipboard.

## Use the Plugin
1. Select one or more layers that use **image fills**.
2. Run **Alt Text Generator**.
3. Paste your Gemini API key, then click **Save & Validate**.
4. Click **Generate Alt Text**.

## What Data Is Sent
To generate alt text, the plugin sends:
- The selected image bytes (the image fill)
- Optional context: the node name and frame name

Data is sent directly to Google’s Gemini API endpoint from within Figma.

## If Something Fails
- **Invalid key**: The plugin will show a validation error. Paste a valid key and try again.
- **Rate limit**: You may see a cooldown message. Wait and retry later.
- **No image fills**: The plugin will skip unsupported layers and show a skip reason.

## Known Constraints (Pilot)
- Only layers with **image fills** are processed.
- Mixed fills are skipped.
- Large batches may take longer; you can cancel mid-run.
- Oversized images are automatically downsampled before API calls.
- If an image is still too large after downsampling, generation fails for that item with a size warning.
