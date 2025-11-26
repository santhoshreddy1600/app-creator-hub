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
    const { planId, sqft, bhk, facing, width, length, floors } = await req.json();
    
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

    if (!floors || typeof floors !== 'number' || floors < 1 || floors > 5) {
      return new Response(
        JSON.stringify({ error: "Floors must be between 1 and 5", success: false }),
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
    
    // Build dimension details
    const dimensionDetails = width && length 
      ? `Plot dimensions: ${width} feet × ${length} feet (${sqft} sq ft total).` 
      : `Total area: ${sqft} square feet.`;
    
    // Define room requirements based on BHK
    const getRoomLayout = (bhk: number) => {
      const layouts = {
        1: "1 master bedroom, 1 bathroom, 1 living room, 1 kitchen, 1 dining area",
        2: "2 bedrooms (1 master with attached bath, 1 guest bedroom), 2 bathrooms, 1 living room, 1 kitchen, 1 dining area",
        3: "3 bedrooms (1 master with attached bath, 2 additional bedrooms), 2-3 bathrooms, 1 living room, 1 kitchen, 1 dining area, optional balcony",
        4: "4 bedrooms (1 master with attached bath, 3 additional bedrooms), 3 bathrooms, 1 large living room, 1 kitchen, 1 dining area, balconies",
        5: "5 bedrooms (1 master suite with attached bath and walk-in closet, 4 additional bedrooms), 4 bathrooms, 1 large living room, 1 family room, 1 kitchen with breakfast area, 1 formal dining room, balconies, optional pooja room"
      };
      return layouts[bhk as keyof typeof layouts] || `${bhk} bedrooms with proportional bathrooms, living areas, kitchen, and dining space`;
    };

    const floorInfo = floors > 1 
      ? `This is a ${floors}-story building. Show floor plans for ALL ${floors} floors stacked vertically or side-by-side, clearly labeled as "Ground Floor", "First Floor", "Second Floor", etc. Each floor should show complete room layouts.` 
      : "This is a single-story building.";

    const prompt = `Create a professional architectural floor plan for a ${bhk} BHK residential house, ${facing} facing. ${dimensionDetails} ${floorInfo}

ROOM REQUIREMENTS: Include ALL these distinct spaces:
${getRoomLayout(bhk)}

VASTU SHASTRA COMPLIANCE (mandatory):
- Main entrance: ${facing} facing with proper placement based on Vastu
- Living Room: North or East zones for prosperity
- Kitchen: Southeast corner (Agni/fire element)
- Master Bedroom: Southwest corner (stability and strength)
- Other Bedrooms: West, South, or Northwest
- Bathrooms: Northwest or Southeast (never Northeast)
- Pooja/Prayer Room: Northeast corner (Ishan corner, most sacred)
- Dining Area: West, East, or North
- Storage/Utilities: Southwest corner below master bedroom

ARCHITECTURAL DETAILS:
- Clear room labels for each space (Living Room, Kitchen, Master Bedroom, Bedroom 2, Bathroom, etc.)
- Wall thickness shown (8-12 inches)
- Door openings with swing direction arrows
- Window placements marked
- Furniture layout suggestions (beds, sofas, dining table, kitchen counters)
- Compass rose showing all 8 directions (N, NE, E, SE, S, SW, W, NW)
- Dimension lines with measurements
- Scale notation (e.g., 1:100)

STYLE: Professional architectural blueprint, black lines on white background, technical drawing style, top-down view, clean and clear labels, proper proportions for ${sqft} sq ft total area.`;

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
