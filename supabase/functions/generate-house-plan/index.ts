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

    // Generate house plan image using AI
    const imagePrompt = `Create a detailed architectural floor plan drawing for a ${bhk} BHK house with ${sqft} square feet, facing ${facing}.

Requirements:
- Professional architectural floor plan view from above
- Clear room labels with dimensions in feet
- All rooms: living room, bedrooms (${bhk}), kitchen, bathrooms, balconies
- Vastu-compliant layout for ${facing} facing entrance
- Include furniture placement suggestions
- MUST show directional compass with clear labels: N (North), NE (Northeast), E (East), SE (Southeast), S (South), SW (Southwest), W (West), NW (Northwest)
- Modern architectural drawing style with clean lines
- Wall thickness visible, door and window placements marked
- Scale notation
- Total area: ${sqft} sq ft labeled
- Proper ventilation and lighting indicators

Style: Professional architectural blueprint, technical drawing, top-down view, black lines on white background with room labels and measurements.`;

    console.log("Generating house plan image with prompt:", imagePrompt);

    const response = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-image",
        prompt: imagePrompt,
        n: 1,
        size: "1024x1024",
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
    
    const imageUrl = data.data?.[0]?.url;
    if (!imageUrl) {
      throw new Error("No image URL in response");
    }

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
