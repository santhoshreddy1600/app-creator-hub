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
    const { planId, sqft, bhk, facing } = await req.json();
    
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");
    if (!GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is not configured");
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Generate single floor plan image using OpenAI
    const floorPlanPrompt = `Create a detailed architectural floor plan drawing for a ${bhk} BHK house with ${sqft} square feet, facing ${facing}.

Requirements:
- Professional architectural floor plan view from above
- Show ground floor layout
- Clear room labels with dimensions in feet
- All rooms: living room, ${bhk} bedrooms, kitchen, bathrooms, balconies
- Vastu-compliant layout for ${facing} facing entrance
- Include furniture placement suggestions
- MUST show directional compass with clear labels: N (North), NE (Northeast), E (East), SE (Southeast), S (South), SW (Southwest), W (West), NW (Northwest)
- Modern architectural drawing style with clean lines
- Wall thickness visible, door and window placements marked
- Scale notation
- Total area: ${sqft} sq ft
- Proper ventilation and lighting indicators

Style: Professional architectural blueprint, technical drawing, top-down view, black lines on white background with room labels and measurements.`;

    console.log("Generating floor plan image with Google Gemini 2.5 Flash (Nano Banana)...");

    // Generate floor plan using Google's Gemini API directly
    // Model: gemini-2.0-flash-exp with image generation capabilities
    const floorPlanResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: floorPlanPrompt
          }]
        }],
        generationConfig: {
          response_modalities: ["image"]
        }
      })
    });

    if (!floorPlanResponse.ok) {
      if (floorPlanResponse.status === 429) {
        console.error("Rate limit exceeded for floor plan generation");
        return new Response(
          JSON.stringify({ 
            error: "Rate limits exceeded. Please try again later.",
            success: false 
          }), 
          { 
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" } 
          }
        );
      }
      if (floorPlanResponse.status === 402) {
        console.error("Payment required for floor plan generation");
        return new Response(
          JSON.stringify({ 
            error: "Payment required, please add funds to your OpenAI account.",
            success: false 
          }), 
          { 
            status: 402,
            headers: { ...corsHeaders, "Content-Type": "application/json" } 
          }
        );
      }
      const errorText = await floorPlanResponse.text();
      console.error("Google Gemini API error:", floorPlanResponse.status, errorText);
      throw new Error(`Floor plan generation failed: ${errorText}`);
    }

    const floorPlanData = await floorPlanResponse.json();
    console.log("Floor plan response received from Google Gemini");
    
    // Extract base64 image from Gemini's response
    const imageData = floorPlanData.candidates?.[0]?.content?.parts?.find((part: any) => part.inline_data)?.inline_data;
    
    if (!imageData || !imageData.data) {
      console.error("No floor plan image in Gemini response:", JSON.stringify(floorPlanData));
      throw new Error("Failed to generate floor plan image");
    }
    
    // Convert to data URL with proper mime type
    const floorPlanImage = `data:${imageData.mime_type};base64,${imageData.data}`;
    
    console.log("Floor plan generated successfully");

    // Update database with the generated image
    const { error: updateError } = await supabaseClient
      .from("architect_plans")
      .update({
        ai_generated_file: JSON.stringify({
          floorPlan: floorPlanImage
        }),
        payment_status: "completed"
      })
      .eq("id", planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with image");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlan: floorPlanImage
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("Error in generate-house-plan:", error);
    return new Response(
      JSON.stringify({ error: error.message, success: false }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
