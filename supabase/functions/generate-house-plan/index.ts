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

    // Generate two images: floor plan and exterior view
    const floorDescription = floors === 1 
      ? 'This is a single-floor (ground floor) house.' 
      : `This is a ${floors}-floor building (G+${floors-1} configuration).`;
    
    // Generate floor plan image
    const floorPlanPrompt = `Create a detailed architectural floor plan drawing for a ${bhk} BHK house with ${sqft} square feet per floor, ${floors} floor(s), facing ${facing}. ${floorDescription}

Requirements:
- Professional architectural floor plan view from above
- Show floor plan for ${floors === 1 ? 'ground floor' : 'each floor with labels (Ground, First, Second, etc.)'}
- Clear room labels with dimensions in feet
- All rooms: living room, bedrooms (${bhk}), kitchen, bathrooms, balconies
- Vastu-compliant layout for ${facing} facing entrance
- Include furniture placement suggestions
- MUST show directional compass with clear labels: N (North), NE (Northeast), E (East), SE (Southeast), S (South), SW (Southwest), W (West), NW (Northwest)
- Modern architectural drawing style with clean lines
- Wall thickness visible, door and window placements marked
- Scale notation
- ${floors > 1 ? `Staircase location clearly marked on all floors` : ''}
- Total area per floor: ${sqft} sq ft
- Proper ventilation and lighting indicators

Style: Professional architectural blueprint, technical drawing, top-down view, black lines on white background with room labels and measurements.`;

    // Generate exterior view image
    const exteriorPrompt = `Create a stunning photorealistic architectural exterior view for a ${bhk} BHK house with ${sqft} square feet per floor, ${floors} floor(s), facing ${facing}. ${floorDescription}

Requirements for Exterior Visualization:
- Photorealistic exterior rendering with high-quality textures
- Show the building from an attractive angle (preferably 45-degree front view)
- ${floors}-story house design clearly visible
- Modern contemporary architectural style with clean lines
- Include realistic materials: walls (painted/textured), roof (tiles/concrete), windows (glass with frames), doors
- Proper lighting and shadows (daytime scene with natural lighting)
- Landscaping elements: small garden, pathway, boundary wall
- ${facing} facing main entrance prominently visible
- Vastu-compliant design principles
- Include balconies for ${bhk} BHK layout
- Realistic colors: earth tones, whites, grays with accent colors
- High detail on architectural elements: columns, railings, window frames
- ${floors > 1 ? `Show all ${floors} floors with clear floor separation` : 'Ground floor elevation clearly visible'}
- Show depth and dimension with proper perspective
- Add some context: sky, trees, ground textures

Style: Photorealistic architectural visualization, modern design, professional quality rendering, natural daylight, clean and attractive exterior view.`;

    console.log("Generating floor plan image...");

    // Generate floor plan
    const floorPlanResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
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
            content: floorPlanPrompt
          }
        ],
        modalities: ["image", "text"]
      }),
    });

    console.log("Generating exterior view image...");

    // Generate exterior view
    const exteriorResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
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
            content: exteriorPrompt
          }
        ],
        modalities: ["image", "text"]
      }),
    });

    // Check both responses
    if (!floorPlanResponse.ok) {
      if (floorPlanResponse.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded, please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (floorPlanResponse.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required, please add funds to your Lovable AI workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errorText = await floorPlanResponse.text();
      console.error("Floor plan AI error:", floorPlanResponse.status, errorText);
      throw new Error(`Floor plan AI error: ${floorPlanResponse.status}`);
    }

    if (!exteriorResponse.ok) {
      if (exteriorResponse.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded, please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (exteriorResponse.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required, please add funds to your Lovable AI workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errorText = await exteriorResponse.text();
      console.error("Exterior view AI error:", exteriorResponse.status, errorText);
      throw new Error(`Exterior view AI error: ${exteriorResponse.status}`);
    }

    const floorPlanData = await floorPlanResponse.json();
    const exteriorData = await exteriorResponse.json();
    console.log("Both AI responses received");

    const floorPlanImage = floorPlanData.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    const exteriorImage = exteriorData.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    
    if (!floorPlanImage || !exteriorImage) {
      throw new Error("No image data received from AI");
    }

    console.log("Both images generated successfully");

    // Combine both images into a JSON object
    const combinedImages = JSON.stringify({
      floorPlan: floorPlanImage,
      exterior: exteriorImage
    });

    // Update the plan record with both generated images
    const { error: updateError } = await supabaseClient
      .from('architect_plans')
      .update({ 
        ai_generated_file: combinedImages,
      })
      .eq('id', planId);

    if (updateError) {
      console.error("Error updating plan:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with both images");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlanUrl: floorPlanImage,
        exteriorUrl: exteriorImage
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
