import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';
import { createAnthropic } from '@ai-sdk/anthropic';
import { generateText } from 'ai';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await request.json();
    const { html_code, css_code, js_code } = body;

    if (!html_code) {
      return json({ error: 'HTML code is required' }, { status: 400 });
    }

    // Get Anthropic API key from environment (support multiple sources)
    const apiKey = context?.cloudflare?.env?.ANTHROPIC_API_KEY || 
                   import.meta.env.VITE_ANTHROPIC_API_KEY || 
                   import.meta.env.ANTHROPIC_API_KEY;
    
    if (!apiKey) {
      console.error('ANTHROPIC_API_KEY not found in environment');
      return json({ error: 'AI service not configured. Please add ANTHROPIC_API_KEY to your environment.' }, { status: 500 });
    }

    // Initialize Anthropic SDK
    const anthropic = createAnthropic({
      apiKey,
    });

    // Prepare the code content for analysis (truncate if too long)
    let codeContent = `HTML:\n${html_code.substring(0, 3000)}`;
    if (css_code) {
      codeContent += `\n\nCSS:\n${css_code.substring(0, 1000)}`;
    }
    if (js_code) {
      codeContent += `\n\nJavaScript:\n${js_code.substring(0, 1000)}`;
    }

    // Create the prompt for AI analysis
    const systemPrompt = `You are an expert web developer analyzing UI components. Your task is to:
1. Generate a concise, descriptive name (3-8 words max)
2. Write a brief description (1-2 sentences) explaining what the component does and its key features
3. Select the most relevant category from this EXACT list (use exact spelling):
   - Hero
   - Header
   - Footer
   - Section
   - Buttons
   - Cards
   - Forms
   - Inputs
   - Loaders
   - Patterns
   - Logo
   - Feature
   - Pricing
   - Testimonial
   - Tooltips

IMPORTANT: You must use the EXACT category name from the list above. Do not create new categories or use variations.

Respond ONLY with a valid JSON object in this exact format (no markdown, no code blocks, just raw JSON):
{"name":"Component Name","description":"Brief description","category":"Exact Category Name"}`;

    const userPrompt = `Analyze this component code and generate metadata:\n\n${codeContent}`;

    // Call Anthropic API using AI SDK
    const { text } = await generateText({
      model: anthropic('claude-3-5-sonnet-20241022'),
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.7,
      maxTokens: 500,
    });

    // Parse the response
    let generatedData;
    try {
      // Clean the response - remove any markdown code blocks if present
      let cleanedText = text.trim();
      if (cleanedText.startsWith('```json')) {
        cleanedText = cleanedText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
      } else if (cleanedText.startsWith('```')) {
        cleanedText = cleanedText.replace(/```\n?/g, '');
      }
      
      // Try to parse as JSON
      generatedData = JSON.parse(cleanedText);
      
      // Validate required fields
      if (!generatedData.name || !generatedData.description || !generatedData.category) {
        throw new Error('Invalid response structure');
      }
    } catch (parseError) {
      console.error('Failed to parse AI response:', parseError);
      console.error('Raw response:', text);
      return json({ 
        error: 'Failed to parse AI response',
        details: 'The AI returned an invalid format. Please try again.' 
      }, { status: 500 });
    }

    return json({
      name: generatedData.name,
      description: generatedData.description,
      category: generatedData.category
    });

  } catch (error) {
    console.error('Error in auto-generate:', error);
    return json({ 
      error: 'Failed to generate metadata',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
