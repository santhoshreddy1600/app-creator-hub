import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft, bhk, facing, floors, planType } = await req.json();
    
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Generate house plan image using AI
    const floorDescription = floors > 1 
      ? `This is a ${floors}-floor building. Create separate floor plans for each floor (Ground floor, 1st floor${floors > 2 ? `, and floors up to ${floors}` : ''}).` 
      : 'This is a single-floor (ground floor) house.';
    
    let imagePrompt = '';
    
    if (planType === '3d') {
      // 3D rendering prompt
      imagePrompt = `Create a stunning photorealistic 3D architectural rendering for a ${bhk} BHK house with ${sqft} square feet total area, facing ${facing}. ${floorDescription}

Requirements for 3D Visualization:
- Photorealistic exterior 3D rendering with high-quality textures
- Show the building from an attractive angle (preferably 45-degree front view)
- ${floors > 1 ? `Display all ${floors} floors clearly visible from outside` : 'Single-story house design'}
- Modern contemporary architectural style with clean lines
- Include realistic materials: walls (painted/textured), roof (tiles/concrete), windows (glass with frames), doors
- Proper lighting and shadows (daytime scene with natural lighting)
- Landscaping elements: small garden, pathway, boundary wall
- ${facing} facing main entrance prominently visible
- Vastu-compliant design principles
- Include balconies for ${bhk} BHK layout
- Realistic colors: earth tones, whites, grays with accent colors
- High detail on architectural elements: columns, railings, window frames
- Ground floor elevation clearly visible
- Show depth and dimension with proper perspective
- Add some context: sky, trees, ground textures

Style: Photorealistic 3D architectural visualization, modern design, professional quality rendering, natural daylight, clean and attractive exterior view.`;
    } else {
      // 2D floor plan prompt
      imagePrompt = `Create a detailed architectural floor plan drawing for a ${bhk} BHK house with ${sqft} square feet total area, facing ${facing}. ${floorDescription}

Requirements:
- Professional architectural floor plan view from above
- ${floors > 1 ? `Show ALL ${floors} floors as separate plans clearly labeled (Ground Floor, 1st Floor, etc.)` : 'Single ground floor plan'}
- Clear room labels with dimensions in feet
- All rooms: living room, bedrooms (${bhk}), kitchen, bathrooms, balconies
- Vastu-compliant layout for ${facing} facing entrance
- Include furniture placement suggestions
- MUST show directional compass with clear labels: N (North), NE (Northeast), E (East), SE (Southeast), S (South), SW (Southwest), W (West), NW (Northwest)
- Modern architectural drawing style with clean lines
- Wall thickness visible, door and window placements marked
- Scale notation
- Total area per floor: ${Math.floor(parseInt(sqft) / floors)} sq ft per floor (${sqft} sq ft total)
- Proper ventilation and lighting indicators
${floors > 1 ? `- Show staircase location on each floor plan\n- Indicate vertical alignment between floors` : ''}

Style: Professional architectural blueprint, technical drawing, top-down view, black lines on white background with room labels and measurements.`;
    }

    console.log("Generating house plan image with prompt:", imagePrompt);

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-image",
        messages: [
          {
            role: "user",
            content: imagePrompt
          }
        ],
        modalities: ["image", "text"]
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded, please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required, please add funds to your Lovable AI workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    console.log("AI response data:", data);
    
    // Extract image from the response - handle different response structures
    let imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    
    // Try alternative response structure
    if (!imageUrl) {
      imageUrl = data.choices?.[0]?.images?.[0]?.image_url?.url;
    }
    
    if (!imageUrl) {
      // Check if AI returned text explanation instead of image
      const textResponse = data.choices?.[0]?.message?.content || data.choices?.[0]?.text;
      
      if (textResponse) {
        console.error("AI could not generate image. Reason:", textResponse);
        throw new Error(`Unable to generate plan: ${textResponse.slice(0, 200)}`);
      }
      
      console.error("No image found in response. Full response:", JSON.stringify(data, null, 2));
      throw new Error("No image was generated. Please check your input parameters.");
    }

    console.log("Successfully extracted image URL");

    // Update the architect_plans table with the generated plan
    const { error: updateError } = await supabaseClient
      .from('architect_plans')
      .update({ 
        ai_generated_file: imageUrl,
        payment_status: 'completed'
      })
      .eq('id', planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Successfully generated and saved house plan for planId:", planId);

    return new Response(
      JSON.stringify({ 
        success: true,
        plan: imageUrl
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "Unknown error" 
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
