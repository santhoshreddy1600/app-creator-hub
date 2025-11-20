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
    
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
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

    console.log("Generating floor plan image with Lovable AI (Gemini Nano Banana)...");

    // Generate floor plan using Lovable AI with Gemini Nano Banana image generation model
    // Model: google/gemini-2.5-flash-image-preview (aka Nano Banana)
    // Fast, high-quality image generation optimized for architectural drawings
    const floorPlanResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-image-preview", // Nano Banana model
        messages: [
          {
            role: "user",
            content: floorPlanPrompt
          }
        ],
        modalities: ["image", "text"]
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
      console.error("Lovable AI error:", floorPlanResponse.status, errorText);
      throw new Error(`Floor plan generation failed: ${errorText}`);
    }

    const floorPlanData = await floorPlanResponse.json();
    console.log("Floor plan response received from Lovable AI");
    
    // Gemini returns base64 image in the images array
    const floorPlanImage = floorPlanData.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    
    if (!floorPlanImage) {
      console.error("No floor plan image in Lovable AI response");
      throw new Error("Failed to generate floor plan image");
    }
    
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
