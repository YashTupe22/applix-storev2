import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CartItem {
  name: string;
  sku: string;
  units: number;
  selling_price: number;
  discount?: number;
  tax?: number;
  hsn?: string;
}

interface CheckoutRequest {
  items: CartItem[];
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
  };
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SHIPROCKET_API_KEY = Deno.env.get('SHIPROCKET_API_KEY');
    const SHIPROCKET_PASSWORD = Deno.env.get('SHIPROCKET_PASSWORD');

    if (!SHIPROCKET_API_KEY || !SHIPROCKET_PASSWORD) {
      console.error('Shiprocket credentials not configured');
      return new Response(
        JSON.stringify({ error: 'Shiprocket credentials not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { items, customer }: CheckoutRequest = await req.json();

    if (!items || items.length === 0) {
      return new Response(
        JSON.stringify({ error: 'No items provided' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Creating Shiprocket checkout with items:', items);

    // First, authenticate with Shiprocket to get token
    const authResponse = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: SHIPROCKET_API_KEY,
        password: SHIPROCKET_PASSWORD,
      }),
    });

    if (!authResponse.ok) {
      const authError = await authResponse.text();
      console.error('Shiprocket auth failed:', authError);
      return new Response(
        JSON.stringify({ error: 'Failed to authenticate with Shiprocket' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authData = await authResponse.json();
    const token = authData.token;

    console.log('Shiprocket authentication successful');

    // Calculate order totals
    const subTotal = items.reduce((sum, item) => sum + (item.selling_price * item.units), 0);

    // Create order in Shiprocket
    const orderPayload = {
      order_id: `ORDER_${Date.now()}`,
      order_date: new Date().toISOString().split('T')[0],
      pickup_location: "Primary",
      channel_id: "",
      comment: "Order from website",
      billing_customer_name: customer?.name || "Customer",
      billing_last_name: "",
      billing_address: "",
      billing_address_2: "",
      billing_city: "",
      billing_pincode: "",
      billing_state: "",
      billing_country: "India",
      billing_email: customer?.email || "",
      billing_phone: customer?.phone || "",
      shipping_is_billing: true,
      order_items: items.map(item => ({
        name: item.name,
        sku: item.sku || `SKU_${Date.now()}`,
        units: item.units,
        selling_price: item.selling_price,
        discount: item.discount || 0,
        tax: item.tax || 0,
        hsn: item.hsn || "",
      })),
      payment_method: "Prepaid",
      sub_total: subTotal,
      length: 10,
      breadth: 10,
      height: 10,
      weight: 0.5,
    };

    // For Shiprocket Checkout widget, we return the token and order data
    // The frontend will use the Shiprocket Checkout SDK
    return new Response(
      JSON.stringify({
        success: true,
        token: token,
        orderData: orderPayload,
        subTotal: subTotal,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in shiprocket-checkout function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
