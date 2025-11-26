import { serve } from "https://deno.land/std@0.170.0/http/server.ts";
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
    
    // Validate inputs
    if (!planId || typeof planId !== 'string') {
      return new Response(
        JSON.stringify({ error: "Invalid plan ID", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!sqft || typeof sqft !== 'number' || sqft < 100 || sqft > 10000) {
      return new Response(
        JSON.stringify({ error: "Square feet must be between 100 and 10,000", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!bhk || typeof bhk !== 'number' || bhk < 1 || bhk > 10) {
      return new Response(
        JSON.stringify({ error: "BHK must be between 1 and 10", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const validFacings = ['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'];
    if (!facing || !validFacings.includes(facing.toLowerCase())) {
      return new Response(
        JSON.stringify({ error: "Invalid facing direction", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const apiKey = Deno.env.get("FREEPIK_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Freepik API key not configured", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    const prompt = `Create a detailed architectural floor plan drawing for a ${bhk} BHK house with ${sqft} square feet, facing ${facing}. IMPORTANT: Follow Vastu Shastra principles strictly - main entrance in auspicious direction based on ${facing} facing, kitchen in southeast (Agni corner), master bedroom in southwest, pooja/prayer room in northeast (Ishan corner), bathrooms in northwest or southeast, living room in north or east. Professional architectural blueprint with room labels, dimensions, furniture placement, directional compass (N, NE, E, SE, S, SW, W, NW), wall thickness, doors, windows, and scale notation. Total area: ${sqft} sq ft. Vastu-compliant modern technical drawing style, black lines on white background.`;

    console.log("Generating floor plan with Freepik...");

    const freepikRes = await fetch(
      "https://api.freepik.com/v1/ai/text-to-image",
      {
        method: "POST",
        headers: {
          "x-freepik-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt: prompt,
          negative_prompt: "blurry, low quality, distorted",
          styling: {
            style: "photo"
          },
          image: {
            size: "square_1_1"
          }
        })
      }
    );

    const data = await freepikRes.json();

    if (!freepikRes.ok) {
      console.error("Freepik error:", data);
      
      if (freepikRes.status === 429) {
        return new Response(
          JSON.stringify({ error: "AI service at capacity. Try again in a few minutes.", success: false }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      return new Response(
        JSON.stringify({ 
          error: data.message || "Failed to generate floor plan. Please check your Freepik API key.", 
          success: false 
        }),
        { status: freepikRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!data.data?.[0]?.base64) {
      return new Response(
        JSON.stringify({ error: "Invalid response from Freepik", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const floorPlanImage = `data:image/png;base64,${data.data[0].base64}`;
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
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error.message || "An unexpected error occurred", 
        success: false 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
