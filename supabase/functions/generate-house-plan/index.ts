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
    
    const STABILITY_API_KEY = Deno.env.get("STABILITY_API_KEY");
    if (!STABILITY_API_KEY) {
      throw new Error("STABILITY_API_KEY is not configured");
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

    console.log("Generating floor plan image with Stability AI (Stable Diffusion 3.5)...");

    // Generate floor plan using Stability AI
    // Using SD3.5 Large model for high-quality architectural drawings
    const formData = new FormData();
    formData.append("prompt", floorPlanPrompt);
    formData.append("output_format", "png");
    formData.append("aspect_ratio", "1:1");
    formData.append("model", "sd3.5-large");
    
    const floorPlanResponse = await fetch("https://api.stability.ai/v2beta/stable-image/generate/sd3", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${STABILITY_API_KEY}`,
        "Accept": "image/*",
      },
      body: formData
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
      console.error("Stability AI error:", floorPlanResponse.status, errorText);
      throw new Error(`Floor plan generation failed: ${errorText}`);
    }

    // Stability AI returns the image directly as binary data
    const imageBlob = await floorPlanResponse.blob();
    const arrayBuffer = await imageBlob.arrayBuffer();
    
    // Convert binary to base64 in chunks to avoid stack overflow
    const uint8Array = new Uint8Array(arrayBuffer);
    let base64Image = '';
    const chunkSize = 8192;
    
    for (let i = 0; i < uint8Array.length; i += chunkSize) {
      const chunk = uint8Array.slice(i, i + chunkSize);
      base64Image += String.fromCharCode.apply(null, Array.from(chunk));
    }
    base64Image = btoa(base64Image);
    
    const floorPlanImage = `data:image/png;base64,${base64Image}`;
    
    console.log("Floor plan generated successfully with Stability AI");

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
